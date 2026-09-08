/** Build/runtime identity included in safe MCP diagnostics. */
export const BUILD_COMMIT = import.meta.env.VITE_BUILD_COMMIT ?? "unknown";
export const RUNTIME_SERVICE = import.meta.env.VITE_RUNTIME_SERVICE ?? "stackshield-web";
