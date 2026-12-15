#include "model.h"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdint>
#include <exception>
#include <format>
#include <memory>
#include <optional>
#include <unordered_set>
#include <utility>
#include <vector>

#include "conversions.h"
#include "data_loader.h"
#include "dtype.h"
#include "error.h"
#include "profiler.h"
#include "schema.h"
#include "tensor_helpers.h"

#include <jsi/jsi.h>

#include <executorch/runtime/backend/backend_options_map.h>
#include <executorch/runtime/backend/interface.h>
#include <executorch/runtime/backend/options.h>
#include <executorch/runtime/core/error.h>
#include <executorch/runtime/core/tag.h>

namespace {
namespace error = rnexecutorch::core::error;

using rnexecutorch::core::error::RnExecuTorchErrorCode;
using rnexecutorch::core::error::RnExecuTorchException;

// MLX keeps every freed buffer cached until it nears its own limit, which is several gigabytes. Buffer sizes
// follow input shapes, so an LLM prefilled with prompts of different lengths grows until iOS kills the app.
// The cap is passed on every load and is read by MLX delegates only.
constexpr int kMlxCacheLimitBytes = 256 << 20;

// Runtime options handed to delegates at load, one block per backend. The map only points at the blocks, so
// they are kept together and the struct can be neither copied nor moved.
struct DelegateLoadOptions {
    executorch::runtime::BackendOptions<1> mlx;
    executorch::runtime::LoadBackendOptionsMap map;

    DelegateLoadOptions() {
        mlx.set_option("cache_limit_bytes", kMlxCacheLimitBytes);
        map.set_options("MLXBackend", mlx.view());
    }
    ~DelegateLoadOptions() = default;
    DelegateLoadOptions(const DelegateLoadOptions &) = delete;
    DelegateLoadOptions &operator=(const DelegateLoadOptions &) = delete;
    DelegateLoadOptions(DelegateLoadOptions &&) = delete;
    DelegateLoadOptions &operator=(DelegateLoadOptions &&) = delete;
};

template <typename T>
T unwrap(RnExecuTorchErrorCode code, const std::string &ctx, executorch::runtime::Result<T> result) {
    if (!result.ok()) {
        throw RnExecuTorchException(code,
                                    std::format("{}: {}", ctx, executorch::runtime::to_string(result.error())),
                                    result.error());
    }
    return std::move(result.get());
}

void unwrap(RnExecuTorchErrorCode code, const std::string &ctx, executorch::runtime::Error error) {
    if (error != executorch::runtime::Error::Ok) {
        throw RnExecuTorchException(code, std::format("{}: {}", ctx, executorch::runtime::to_string(error)), error);
    }
}

void requireRegisteredBackends(const std::string &modelPath, const std::string &methodName,
                               const std::vector<std::string> &backends) {
    for (const auto &name : backends) {
        if (executorch::runtime::get_backend_class(name.c_str()) != nullptr) {
            continue;
        }
        auto configName = name.substr(0, name.rfind("Backend"));
        std::ranges::transform(configName, configName.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });

        const auto errorMsg = std::format("Model '{}': method '{}' runs on {}, which this app does not link. Add \"{}\" to "
                                          "\"react-native-executorch\".backends in the app's package.json.",
                                          modelPath, methodName, name, configName);
        throw error::LoadFailed(errorMsg, executorch::runtime::Error::NotFound);
    }
}

} // namespace

namespace rnexecutorch::core::model {
namespace jsi = facebook::jsi;
namespace conversions = rnexecutorch::core::conversions;

using executorch::extension::Module;
using rnexecutorch::core::tensor::TensorHostObject;

ModelHostObject::ModelHostObject(std::optional<std::string> modelPath,
                                 std::unique_ptr<Module> module,
                                 const bool eagerLoadMethods,
                                 const std::vector<std::string> &dataPaths)
    : modelPath_(std::move(modelPath)),
      etModule_(std::move(module)) {

    auto loadError = etModule_->load(DelegateLoadOptions().map);
    if (!etModule_->is_loaded()) {
        std::string externalWeightsContext;

        if (!dataPaths.empty()) {
            externalWeightsContext = " (external weights:";
            for (const auto &path : dataPaths) {
                externalWeightsContext += std::format(" '{}'", path);
            }
            externalWeightsContext += ')';
        }

        const std::string errorMsg = executorch::runtime::to_string(loadError);
        throw error::LoadFailed(std::format("Failed to load model from '{}'{}: {}",
                                            modelPath_.value_or("callback source"), externalWeightsContext, errorMsg),
                                loadError);
    }

    const auto methodNames = unwrap(RnExecuTorchErrorCode::LoadFailed, "method names", etModule_->method_names());
    schema::ModelSpec overrideSpec;

    if (methodNames.contains(kGetModelSchemaMethod)) {
        auto ctx = std::format("Execute '{}'", kGetModelSchemaMethod);
        auto result = unwrap(RnExecuTorchErrorCode::LoadFailed, ctx, etModule_->execute(kGetModelSchemaMethod));

        if (result.empty() || result[0].tag != executorch::runtime::Tag::String) {
            throw error::SchemaMismatch(std::format("{} must return a single string value", ctx));
        }

        auto jsonStr = std::string(result[0].toString());
        overrideSpec = schema::parseModelSpecJson(ctx, jsonStr);
    }

    for (const auto &methodName : methodNames) {
        auto ctx = std::format("Method '{}'", methodName);
        auto methodMeta = unwrap(RnExecuTorchErrorCode::LoadFailed, ctx, etModule_->method_meta(methodName));
        backends_[methodName] = schema::getUsedBackends(methodMeta);

        if (eagerLoadMethods && methodName != kGetModelSchemaMethod) {
            requireRegisteredBackends(modelPath_.value_or("callback source"), methodName, backends_[methodName]);
            auto loadCtx = std::format("Load method '{}' failed. The model export might be broken or "
                                       "incompatible with the linked ExecuTorch runtime version, or external weights "
                                       "might be missing. Error",
                                       methodName);
            unwrap(RnExecuTorchErrorCode::LoadFailed, loadCtx, etModule_->load_method(methodName));
        }

        spec_[methodName] = schema::methodSpecFromMetadata(methodMeta);

        if (overrideSpec.contains(methodName)) {
            spec_[methodName] = std::move(overrideSpec[methodName]);
        }

        schema::validateSpec(spec_[methodName], methodMeta, ctx + " metadata validation");
    }
}

jsi::Value ModelHostObject::get(jsi::Runtime &rt, const jsi::PropNameID &name) {
    auto nameStr = name.utf8(rt);

    if (nameStr == "path") {
        return modelPath_ ? jsi::String::createFromUtf8(rt, *modelPath_) : jsi::Value::undefined();
    }

    if (nameStr == "schema") {
        return schema::modelSpecToJs(rt, spec_);
    }

    if (nameStr == "backends") {
        return schema::backendsToJs(rt, backends_);
    }

    if (nameStr == "execute") {
        auto self = shared_from_this();
        auto fnBody = [self](jsi::Runtime &rt, const jsi::Value & /*thisVal*/, const jsi::Value *args, size_t count) -> jsi::Value {
            if (count != 3) {
                throw error::InvalidArgument("execute: Usage: execute(methodName, inputs, outputTensors)");
            }

            std::unique_lock<std::mutex> lock(self->mutex_, std::try_to_lock);
            if (!lock.owns_lock()) {
                throw error::ResourceBusy("execute: Model is currently in use");
            }

            if (!self->etModule_) {
                throw error::ResourceDisposed("execute: Model has been disposed");
            }

            auto methodName = conversions::asType<std::string>(rt, "execute: methodName", args[0]);
            if (!self->spec_.contains(methodName)) {
                throw error::InvalidArgument(std::format("execute: Unknown method '{}'", methodName));
            }
            const auto &methodSpec = self->spec_.at(methodName);

            auto inputsArray = conversions::asType<jsi::Array>(rt, "execute: inputs", args[1]);
            auto outputTensorsArray = conversions::asType<jsi::Array>(rt, "execute: outputTensors", args[2]);

            if (inputsArray.size(rt) != methodSpec.inputs.size()) {
                throw error::InvalidArgument(std::format("execute: Incorrect size for inputs of method '{}': got {}, expected {}",
                                                         methodName, inputsArray.size(rt), methodSpec.inputs.size()));
            }

            std::vector<executorch::runtime::EValue> inputs(methodSpec.inputs.size());
            std::vector<std::unique_lock<std::shared_mutex>> tensorLocks;
            std::unordered_set<TensorHostObject *> lockedTensors;
            std::vector<std::vector<int32_t>> inputShapes;

            for (size_t i = 0; i < methodSpec.inputs.size(); ++i) {
                auto ctx = std::format("execute: inputs[{}]", i);
                auto tag = methodSpec.inputs[i].tag;
                auto val = inputsArray.getValueAtIndex(rt, i);

                switch (tag) {
                case executorch::runtime::Tag::Tensor: {
                    const auto &tSpec = methodSpec.inputs[i];
                    auto tensorHostObject = tensor::fromJs(rt, ctx, val, tSpec.dtype, tSpec.shape);

                    if (!lockedTensors.insert(tensorHostObject.get()).second) {
                        throw error::InvalidArgument("execute: Tensor aliasing detected. "
                                                     "The same tensor was passed multiple times.");
                    }
                    tensorLocks.emplace_back(tensor::tryLockUnique(rt, ctx, tensorHostObject));
                    inputShapes.push_back(tensorHostObject->shape_);
                    inputs[i] = tensorHostObject->tensor_;
                    break;
                }
                case executorch::runtime::Tag::Double:
                    inputs[i] = conversions::asType<double>(rt, ctx, val);
                    break;
                case executorch::runtime::Tag::Int:
                    inputs[i] = conversions::asType<int64_t>(rt, ctx, val);
                    break;
                case executorch::runtime::Tag::Bool:
                    inputs[i] = conversions::asType<bool>(rt, ctx, val);
                    break;
                case executorch::runtime::Tag::None:
                    inputs[i] = executorch::runtime::EValue();
                    break;
                default:
                    throw error::InvalidArgument(std::format("{}: Unsupported input type: {}",
                                                             ctx, executorch::runtime::tag_to_string(tag)));
                }
            }

            schema::validateRuntimeConstraints(rt, methodSpec.runtimeConstraints, inputShapes,
                                               std::format("execute: method '{}'", methodName));
            if (!self->etModule_->is_method_loaded(methodName)) {
                requireRegisteredBackends(self->modelPath_.value_or("callback source"), methodName, self->backends_.at(methodName));
            }

            auto startTime = std::chrono::high_resolution_clock::now();
            auto executeResult = self->etModule_->execute(methodName, inputs);
            auto finishTime = std::chrono::high_resolution_clock::now();

#ifdef EXECUTORCH_ENABLE_EXECUTION_PROFILING
            // Recorded in nanoseconds: the millisecond log rounds a sub-millisecond inference to 0.
            auto durationNs = std::chrono::duration_cast<std::chrono::nanoseconds>(finishTime - startTime).count();
            auto durationMs = durationNs / 1'000'000;

            profiler::record(self->modelPath_.value_or("callback source"), methodName, durationNs);

            auto consoleObj = conversions::asType<jsi::Object>(rt, "console", rt.global().getProperty(rt, "console"));
            auto logFn = conversions::asType<jsi::Function>(rt, "console.log", consoleObj.getProperty(rt, "log"));
            auto info = std::format("Execution of method '{}' took {} ms", methodName, durationMs);
            logFn.callWithThis(rt, consoleObj, {jsi::String::createFromUtf8(rt, info)});
#endif

            auto result = unwrap(RnExecuTorchErrorCode::ExecutionFailed,
                                 std::format("execute: Method '{}' failed.\n"
                                             "\n"
                                             "Common causes:\n"
                                             "  1. Backend not registered\n"
                                             "     Ensure backends from `model.backends` are registered\n"
                                             "     in the ExecuTorch runtime\n"
                                             "     (use `getRegisteredBackends()` to check registered backends).\n"
                                             "\n"
                                             "  2. Shape/constraint mismatch\n"
                                             "     If the model uses dynamic shapes or runtime constraints\n"
                                             "     (e.g. equality between dimensions), export a companion\n"
                                             "     method returning a JSON model spec\n"
                                             "     (see `src/core/schema.ts` for the JSON structure).\n"
                                             "     Without it, validation falls back to static metadata\n"
                                             "     from ExecuTorch which only contains upper bounds and\n"
                                             "     does not capture runtime constraints.\n"
                                             "\n"
                                             "  3. Bad model export\n"
                                             "     The model export itself might be broken or invalid.\n"
                                             "\n"
                                             "Error",
                                             methodName),
                                 std::move(executeResult));

            auto jsOutputArray = jsi::Array(rt, result.size());
            size_t outputIdx = 0;
            size_t tensorOutputIdx = 0;

            for (const auto &output : result) {
                switch (output.tag) {
                case executorch::runtime::Tag::Tensor: {
                    if (tensorOutputIdx >= outputTensorsArray.size(rt)) {
                        throw error::InvalidArgument(std::format("execute: Not enough tensor output placeholders in outputTensors"
                                                                 " (provided {}, expected at least {})",
                                                                 outputTensorsArray.size(rt), tensorOutputIdx + 1));
                    }

                    auto ctx = std::format("execute: outputTensors[{}]", tensorOutputIdx);
                    auto val = outputTensorsArray.getValueAtIndex(rt, tensorOutputIdx);

                    auto dtype = types::dtypeFromScalarType(output.toTensor().dtype());
                    auto shape = output.toTensor().sizes();
                    auto tensorHostObject = tensor::fromJs(rt, ctx, val, dtype, shape);

                    if (!lockedTensors.insert(tensorHostObject.get()).second) {
                        throw error::InvalidArgument("execute: Tensor aliasing detected. "
                                                     "The same tensor was passed multiple times.");
                    }
                    tensorLocks.emplace_back(tensor::tryLockUnique(rt, ctx, tensorHostObject));
                    std::memcpy(tensorHostObject->data_.get(),
                                output.toTensor().const_data_ptr(),
                                output.toTensor().nbytes());

                    jsOutputArray.setValueAtIndex(rt, outputIdx, val);
                    ++tensorOutputIdx;
                    break;
                }
                case executorch::runtime::Tag::Double:
                    jsOutputArray.setValueAtIndex(rt, outputIdx, output.toDouble());
                    break;
                case executorch::runtime::Tag::Int:
                    jsOutputArray.setValueAtIndex(rt, outputIdx, static_cast<double>(output.toInt()));
                    break;
                case executorch::runtime::Tag::Bool:
                    jsOutputArray.setValueAtIndex(rt, outputIdx, output.toBool());
                    break;
                case executorch::runtime::Tag::None:
                    jsOutputArray.setValueAtIndex(rt, outputIdx, jsi::Value::null());
                    break;
                case executorch::runtime::Tag::String:
                    jsOutputArray.setValueAtIndex(rt, outputIdx, jsi::String::createFromUtf8(rt, std::string(output.toString())));
                    break;
                default:
                    throw error::ExecutionFailed(std::format("execute: Unsupported return type: {}",
                                                             executorch::runtime::tag_to_string(output.tag)));
                }

                ++outputIdx;
            }

            return jsOutputArray;
        };
        return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "execute"), 3, error::guarded(fnBody));
    }

    if (nameStr == "dispose") {
        auto self = shared_from_this();
        auto fnBody = [self](jsi::Runtime & /*rt*/, const jsi::Value & /*thisVal*/, const jsi::Value * /*args*/, size_t count) -> jsi::Value {
            if (count != 0) {
                throw error::InvalidArgument("dispose: Usage: dispose()");
            }

            std::unique_lock<std::mutex> lock(self->mutex_);

            if (!self->etModule_) {
                throw error::ResourceDisposed("dispose: Model has already been disposed");
            }

            self->etModule_.reset();

            return jsi::Value::undefined();
        };
        return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "dispose"), 0, error::guarded(fnBody));
    }

    return jsi::Value::undefined();
}

std::vector<facebook::jsi::PropNameID> ModelHostObject::getPropertyNames(jsi::Runtime &rt) {
    std::vector<facebook::jsi::PropNameID> properties;
    properties.push_back(jsi::PropNameID::forAscii(rt, "path"));
    properties.push_back(jsi::PropNameID::forAscii(rt, "schema"));
    properties.push_back(jsi::PropNameID::forAscii(rt, "backends"));
    properties.push_back(jsi::PropNameID::forAscii(rt, "execute"));
    properties.push_back(jsi::PropNameID::forAscii(rt, "dispose"));
    return properties;
}

void install_loadModel(jsi::Runtime &rt, jsi::Object &module) {
    const auto *name = "loadModel";
    auto fnBody = [](jsi::Runtime &rt, const jsi::Value & /*thisVal*/, const jsi::Value *args, size_t count) -> jsi::Value {
        if (count < 1 || count > 2) {
            throw error::InvalidArgument("loadModel: Usage: loadModel(source, options?)");
        }

        bool eagerLoadMethods = true;
        if (count >= 2 && !args[1].isUndefined() && !args[1].isNull()) {
            auto options = conversions::asType<jsi::Object>(rt, "loadModel: options", args[1]);
            eagerLoadMethods = conversions::getOptionalProperty<bool>(rt, "loadModel: options", options, "eagerLoadMethods").value_or(true);
        }

        if (args[0].isString()) {
            auto path = conversions::asType<std::string>(rt, "loadModel: source", args[0]);
            auto etModule = std::make_unique<Module>(path, Module::LoadMode::Mmap);
            auto model = std::make_shared<ModelHostObject>(std::move(path), std::move(etModule), eagerLoadMethods, std::vector<std::string>{});
            return jsi::Object::createFromHostObject(rt, std::move(model));
        }

        auto source = conversions::asType<jsi::Object>(rt, "loadModel: source", args[0]);
        auto programPath = conversions::getOptionalProperty<std::string>(rt, "loadModel: source", source, "programPath");
        auto dataMapPath = conversions::getOptionalProperty<jsi::Value>(rt, "loadModel: source", source, "dataMapPath");
        auto programLoader = conversions::getOptionalProperty<jsi::Value>(rt, "loadModel: source", source, "programLoader");
        auto dataMapLoader = conversions::getOptionalProperty<jsi::Value>(rt, "loadModel: source", source, "dataMapLoader");

        if (programPath && dataMapPath) {
            std::vector<std::string> dataPaths;

            if (dataMapPath->isString()) {
                auto dataPath = conversions::asType<std::string>(rt, "loadModel: source.dataMapPath", *dataMapPath);
                dataPaths.push_back(std::move(dataPath));
            } else {
                dataPaths = conversions::asVector<std::string>(rt, "loadModel: source.dataMapPath", *dataMapPath);
            }

            if (dataPaths.empty() || std::ranges::any_of(dataPaths, [](const auto &path) { return path.empty(); })) {
                throw error::InvalidArgument("loadModel: source.dataMapPath must contain at least one nonempty path");
            }

            auto etModule = std::make_unique<Module>(*programPath, dataPaths, Module::LoadMode::Mmap);
            auto model = std::make_shared<ModelHostObject>(std::move(programPath), std::move(etModule), eagerLoadMethods, dataPaths);

            return jsi::Object::createFromHostObject(rt, std::move(model));
        }

        if (programLoader) {
            if (!eagerLoadMethods) {
                throw error::InvalidArgument("loadModel: callback loaders require eagerLoadMethods: true");
            }

            data_loader::LoadSession loaders(rt);
            auto program = loaders.create("loadModel: source.programLoader", *programLoader);

            std::unique_ptr<executorch::runtime::DataLoader> data;
            if (dataMapLoader) {
                data = loaders.create("loadModel: source.dataMapLoader", *dataMapLoader);
            }

            auto etModule = std::make_unique<Module>(std::move(program), nullptr, nullptr, nullptr, std::move(data));

            try {
                auto model = std::make_shared<ModelHostObject>(std::nullopt, std::move(etModule), eagerLoadMethods, std::vector<std::string>{});
                loaders.rethrowIfFailed();

                return jsi::Object::createFromHostObject(rt, std::move(model));
            } catch (...) {
                loaders.rethrowIfFailed();
                throw;
            }
        }

        throw error::InvalidArgument("loadModel: source must contain either programPath/dataMapPath or programLoader/dataMapLoader");
    };
    auto fn = jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, name), 2, error::guarded(fnBody));

    module.setProperty(rt, name, fn);
}
} // namespace rnexecutorch::core::model
