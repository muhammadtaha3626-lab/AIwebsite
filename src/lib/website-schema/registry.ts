/**
 * Controlled component registry for website JSON 1.0.0.
 * Unsupported types are rejected — never executed as code.
 */

export const WEBSITE_SCHEMA_VERSION = "1.0.0" as const;

export const SUPPORTED_COMPONENT_TYPES = [
  "container",
  "heading",
  "text",
  "image",
  "button",
  "hero",
  "services",
  "testimonials",
  "cta",
  "navigation",
  "header",
  "footer",
  "contact_form",
] as const;

export type SupportedComponentType = (typeof SUPPORTED_COMPONENT_TYPES)[number];

/** Explicitly forbidden / unsupported by default */
export const UNSUPPORTED_COMPONENT_TYPES = [
  "html_embed",
  "script",
  "custom_code",
  "raw_html",
] as const;

export const SUPPORTED_SET = new Set<string>(SUPPORTED_COMPONENT_TYPES);
export const FORBIDDEN_SET = new Set<string>(UNSUPPORTED_COMPONENT_TYPES);

export function isSupportedComponentType(type: string): type is SupportedComponentType {
  return SUPPORTED_SET.has(type);
}

export function isForbiddenComponentType(type: string): boolean {
  return FORBIDDEN_SET.has(type);
}
