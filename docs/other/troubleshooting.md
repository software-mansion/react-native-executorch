# Troubleshooting

Failures that come from how a project is set up rather than from the library itself. Each one is reproducible, so the symptom is quoted exactly — search this page for the error you got.

## `Build input files cannot be found` after install[​](#build-input-files-cannot-be-found-after-install "Direct link to build-input-files-cannot-be-found-after-install")

```text
error: Build input files cannot be found:
'.../XnnpackBackend.xcframework/ios-arm64-simulator/libXnnpackBackend.a'

```

The native artifacts are not in the npm tarball. They are downloaded by a **postinstall** hook, and your package manager skipped it:

* **pnpm 10 and later block dependency build scripts by default** and print `Ignored build scripts: react-native-executorch` during install. Installing with `--allow-build=react-native-executorch` (pnpm 10.4+) avoids it.
* **bun** does the same for any package not in `trustedDependencies`.
* **npm 12 and later** (and npm 11.16+ with `strict-allow-scripts=true`) skip install scripts of packages not listed in `allowScripts`, with only a warning.
* `--ignore-scripts`, and `npm ci --ignore-scripts`, do the same.

Nothing fails at that point — not even `pod install`, which does not check that a vendored framework exists — so the error only appears once Xcode goes looking for the file. Recent versions fail during `pod install` (and during the Android configure phase) with this fix in the message instead. Re-run the hook:

```bash
pnpm approve-builds                           # pnpm 10.1+, select it
bun pm trust react-native-executorch          # bun
npm approve-scripts react-native-executorch   # npm 12+, then:
npm rebuild react-native-executorch           # npm
node node_modules/react-native-executorch/scripts/download-libs.js

```

## `Multiple commands produce .../Headers/Types.h`[​](#multiple-commands-produce-headerstypesh "Direct link to multiple-commands-produce-headerstypesh")

An app built with `use_frameworks!` — directly, as Firebase requires, or through expo-build-properties' `"useFrameworks": "static"` — makes CocoaPods build the pod as a framework and flat-copy its public headers into one directory. Versions up to 0.10.0 published every header, and several share a basename, so the build fails while it is still being planned.

Update the library. On 0.10.0 exactly, force the pod back to a static library:

```ruby
pre_install do |installer|
  installer.pod_targets.each do |pod|
    if pod.name == 'react-native-executorch'
      def pod.build_type
        Pod::BuildType.static_library
      end
    end
  end
end

```

Expo SDK 55 and later already do this for you: their autolinking downgrades every pod that vendors an `.xcframework` to a static library, which is why an Expo app usually never sees this. Setting `buildReactNativeFromSource: true` turns that off again.

## `transitive dependencies that include statically linked binaries`[​](#transitive-dependencies-that-include-statically-linked-binaries "Direct link to transitive-dependencies-that-include-statically-linked-binaries")

```text
[!] The 'Pods-YourApp' target has transitive dependencies that include
statically linked binaries: (.../opencv-rne/opencv2.xcframework)

```

Versions before 0.11 could not be built with **dynamic** frameworks, which `use_frameworks!` with no argument means and which `@react-native-firebase` 27+ requires. Update the library; on an older version, ask for static frameworks:

```ruby
use_frameworks! :linkage => :static

```

## `frameworks with conflicting names: opencv2.xcframework`[​](#frameworks-with-conflicting-names-opencv2xcframework "Direct link to frameworks-with-conflicting-names-opencv2xcframework")

Another pod vendors OpenCV under the same framework name — `react-native-fast-opencv` (via `FastOpenCV-iOS`) is the common one — and CocoaPods installs only one framework called `opencv2`.

Recent versions handle this for you: when `react-native-fast-opencv` is installed alongside this library, we depend on the OpenCV it vendors instead of our own, and compile against that copy's headers. `pod install` prints which one it chose. Nothing to configure, and both libraries work in the same app.

To force the choice, name the pod that should provide OpenCV:

```json
{
  "react-native-executorch": {
    "opencvPod": "opencv-rne"
  }
}

```

`opencv-rne` is ours; any pod that vendors an `opencv2.xcframework` is accepted. We only use `opencv2/core.hpp` and `opencv2/imgproc.hpp`, so an OpenCV 4.x build serves. Forcing ours while another OpenCV is installed brings the conflict back, which is what the setting is for when you would rather drop the other library.

If you do not use this library's vision tasks at all, drop its OpenCV instead:

```json
{
  "react-native-executorch": {
    "backends": ["xnnpack", "coreml", "mlx"],
    "libs": ["phonemis"]
  }
}

```

Re-run your package manager's install afterwards. See [Native Libraries](https://docs.swmansion.com/react-native-executorch/docs/core-and-advanced/native-libraries.md) for what each entry covers — leaving `opencv` out disables every computer-vision task.

## `None of the architectures in ARCHS (x86_64) are valid`[​](#none-of-the-architectures-in-archs-x86_64-are-valid "Direct link to none-of-the-architectures-in-archs-x86_64-are-valid")

The library ships `arm64` slices only, and the podspec excludes `x86_64` from simulator builds. **Intel Macs cannot build for the iOS simulator**, and neither can an Apple silicon Mac running Xcode under Rosetta, or an Intel macOS CI image. Use an Apple silicon machine, or a physical device.

## `The platform of the target ... may not be compatible`[​](#the-platform-of-the-target--may-not-be-compatible "Direct link to the-platform-of-the-target--may-not-be-compatible")

```text
[!] The platform of the target `YourApp` (iOS 16.4) may not be compatible with
`react-native-executorch (0.10.0)` which has a minimum requirement of iOS 17.0.

```

This is a **warning**, so `pod install` still succeeds and the failure surfaces later. On the bare template, whose default is iOS 15.1, `pod install` fails instead: `required a higher minimum deployment target`. The library needs iOS 17: set `platform :ios, '17.0'` in the `Podfile`, or in an Expo app:

```json
["expo-build-properties", { "ios": { "deploymentTarget": "17.0" } }]

```

## `deployment target 'IPHONEOS_DEPLOYMENT_TARGET' is set to 11.0`[​](#deployment-target-iphoneos_deployment_target-is-set-to-110 "Direct link to deployment-target-iphoneos_deployment_target-is-set-to-110")

```text
error: The iOS Simulator deployment target 'IPHONEOS_DEPLOYMENT_TARGET' is set
to 11.0, but the range of supported deployment target versions is 15.0 to 27.2.x.
(in target 'react-native-blob-util-ReactNativeBlobUtilPrivacyInfo')

```

`react-native-blob-util` 0.25 declares iOS 11, which Xcode 27 rejects. Upgrade to 1.1 or newer. On React Native 0.83, which 1.x does not support, raise its targets in the `Podfile` (Expo SDK 56 and later do this for you):

```ruby
post_install do |installer|
  installer.pods_project.targets.each do |t|
    t.build_configurations.each do |c|
      c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1' if c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 15.0
    end
  end
end

```

## The `react-native-executorch` config block is ignored[​](#the-react-native-executorch-config-block-is-ignored "Direct link to the-react-native-executorch-config-block-is-ignored")

The postinstall hook reads the block from the directory where the install was invoked (`INIT_CWD`), then from every `package.json` above the installed package. In a hoisted monorepo both land on the **workspace root**, so a block in `apps/mobile/package.json` is never seen — put it in the root `package.json` instead. The install log names the manifest that won, and `node_modules/react-native-executorch/rne-build-config.json` records which flags were written.

## An old Android device or emulator crashes on load[​](#an-old-android-device-or-emulator-crashes-on-load "Direct link to An old Android device or emulator crashes on load")

Native code is shipped for `arm64-v8a` and `x86_64` only. A build that also produces `armeabi-v7a` or `x86` splits (React Native's default `reactNativeArchitectures` lists all four) will package those without the library's `.so`, and importing the library throws `LOAD_FAILED` on such a device. Restrict the app to the supported ABIs:

```properties
reactNativeArchitectures=arm64-v8a,x86_64

```
