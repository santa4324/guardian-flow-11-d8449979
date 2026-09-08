/** Build/runtime identity included in safe MCP diagnostics. */
declare const __STACKSHIELD_BUILD_COMMIT__: string | undefined;
declare const __STACKSHIELD_RUNTIME_SERVICE__: string | undefined;
export const BUILD_COMMIT = typeof __STACKSHIELD_BUILD_COMMIT__ === "string" ? __STACKSHIELD_BUILD_COMMIT__ : "unknown";
export const RUNTIME_SERVICE = typeof __STACKSHIELD_RUNTIME_SERVICE__ === "string" ? __STACKSHIELD_RUNTIME_SERVICE__ : "unknown";
