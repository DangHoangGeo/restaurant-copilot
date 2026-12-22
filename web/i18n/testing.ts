// Test support: next-intl ships only ES modules, which Jest does not load here.
// This stands in for its hooks with the real message files.
type Tree = { [key: string]: string | Tree };

function lookup(tree: Tree, key: string): string | Tree | undefined {
  return key
    .split(".")
    .reduce<
      string | Tree | undefined
    >((node, part) => (typeof node === "object" ? node[part] : undefined), tree);
}

export function intlMock(locale: string, messages: Tree) {
  const cache = new Map<string, unknown>();
  // next-intl returns the same function on every render, and effects rely on it.
  const useTranslations = (namespace = "") => {
    const known = cache.get(namespace);
    if (known) return known;
    const find = (key: string) =>
      lookup(messages, namespace ? `${namespace}.${key}` : key);
    const translate = (key: string, values: Record<string, unknown> = {}) => {
      const text = find(key);
      if (typeof text !== "string")
        throw new Error(`Missing message ${namespace}.${key} (${locale})`);
      return text.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(values[name]),
      );
    };
    const result = Object.assign(translate, {
      has: (key: string) => find(key) !== undefined,
      rich: translate,
    });
    cache.set(namespace, result);
    return result;
  };
  return {
    useLocale: () => locale,
    useTranslations,
    useFormatter: () => ({
      dateTime: (date: Date, options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, options).format(date),
    }),
  };
}
