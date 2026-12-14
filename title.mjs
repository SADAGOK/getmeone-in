export function titleCase(text) {
  if (!text || /^(https?:|www\.)|@/.test(text)) return text;
  const words = text.split(/(\s+)/);
  return words
    .map((w, i) => {
      if (
        i &&
        i < words.length - 1 &&
        /^(a|an|the|and|but|or|nor|at|by|for|from|in|into|of|on|over|to|with|between|through|under)$/i.test(
          w,
        )
      )
        return w.toLowerCase();
      return /[a-z][A-Z]/.test(w)
        ? w
        : w.replace(/^[a-z]/, (c) => c.toUpperCase());
    })
    .join("");
}
