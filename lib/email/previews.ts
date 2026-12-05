import type { RenderedEmail } from "./components";

export interface EmailPreviews<Input> {
  template: string;
  base: Input;
  /** One axis per conditional input, its values keyed by the name a variant shows. */
  axes: { [K in keyof Input]?: Record<string, Input[K]> };
  render(input: Input): RenderedEmail;
}

export interface PreviewVariant<Input> {
  name: string;
  input: Input;
}

export function previewVariants<Input>(
  previews: EmailPreviews<Input>,
): PreviewVariant<Input>[] {
  let variants: { names: string[]; input: Input }[] = [
    { names: [], input: previews.base },
  ];

  for (const [key, values] of Object.entries(previews.axes)) {
    variants = variants.flatMap((variant) =>
      Object.entries(values as Record<string, unknown>).map(
        ([name, value]) => ({
          names: [...variant.names, name],
          input: { ...variant.input, [key]: value },
        }),
      ),
    );
  }

  return variants.map(({ names, input }) => ({
    name: names.length > 0 ? names.join(" · ") : "default",
    input,
  }));
}
