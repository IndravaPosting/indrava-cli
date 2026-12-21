import { InputError, seconds } from "@indrava/sdk";

// the SDK's input error is the CLI's usage error: one class, so SDK checks exit as usage errors
export { InputError as UsageError, seconds };
