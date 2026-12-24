/**
 * Does a rate card package match what was typed? Looks at the package and
 * everything inside it. Every word has to be found somewhere, in any order,
 * so "birthday burger" finds the birthday package that has a burger in it.
 */
export function matchesPackage(pkg, typed, extra = []) {
  const text = [
    pkg.name, pkg.code, pkg.description, pkg.rate, ...extra,
    ...(pkg.items || []).flatMap((i) => [i.productName, i.description, i.sku, i.businessUnit, i.basePrice]),
  ]
    .filter((v) => v !== null && v !== undefined)
    .join(" ")
    .toLowerCase();

  return typed.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
