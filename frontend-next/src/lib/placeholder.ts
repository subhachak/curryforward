const BAKED = /cake|cookie|muffin|brownie|bread|pastry|bake|biscuit|pie|tart|buttercream|frosting/i;
const SWEET = /dessert|sweet|mishti|sondesh|sandesh|doi|payesh|kheer|halwa|pudding|ice cream|chocolate/i;

/** The illustration shown for a recipe that has no photo yet. */
export function placeholderFor(recipe: { name: string; category?: string | null; cuisine_tags?: string[] | null }) {
  const words = [recipe.name, recipe.category, ...(recipe.cuisine_tags ?? [])].join(" ");
  const kind = BAKED.test(words) ? "bake" : SWEET.test(words) ? "sweet" : "curry";
  return `/brand/cf/placeholders/${kind}.svg`;
}
