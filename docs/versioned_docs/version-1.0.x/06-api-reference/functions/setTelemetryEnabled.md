# Function: setTelemetryEnabled()

> **setTelemetryEnabled**(`enabled`): `void`

Defined in: [fetcher/telemetry.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/fetcher/telemetry.ts#L33)

Enables or disables the anonymous download analytics sent to Software Mansion.
Analytics are enabled by default; call `setTelemetryEnabled(false)` (e.g. once
at app startup) to opt out. This does not affect the Hugging Face download
counter, a standard model-download stat that always fires.

## Parameters

### enabled

`boolean`

Whether to send anonymous download analytics.

## Returns

`void`
