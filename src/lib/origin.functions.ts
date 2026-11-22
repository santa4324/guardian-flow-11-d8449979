import { createServerFn } from "@tanstack/react-start";
import { trustedAppOrigin } from "./trusted-origin.server";

export const getRequestOrigin = createServerFn({ method: "GET" }).handler(
  () => trustedAppOrigin(),
);
