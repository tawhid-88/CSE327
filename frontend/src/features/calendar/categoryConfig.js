/**
 * One reusable category configuration: labels and colours for chips, legend, filters
 * and badges. Values mirror calendar_sync/categories.py on the backend.
 * Colours come from the approved design (Figure 4).
 */
export const CATEGORIES = [
  { value: "deadline", label: "Deadline", color: "#f79009", bg: "#fef0c7", text: "#93370d" },
  { value: "exam", label: "Exam", color: "#f04438", bg: "#fee4e2", text: "#b42318" },
  { value: "club_event", label: "Club event", color: "#2e90fa", bg: "#d1e9ff", text: "#1849a9" },
  { value: "advising", label: "Advising", color: "#12b76a", bg: "#d1fadf", text: "#05603a" },
  { value: "other", label: "Other", color: "#667085", bg: "#eaecf0", text: "#344054" },
];

const BY_VALUE = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));

export const getCategory = (value) => BY_VALUE[value] || BY_VALUE.other;

/** CSS custom properties for an element that should wear a category's colours. */
export const categoryStyle = (value) => {
  const c = getCategory(value);
  return { "--cat-color": c.color, "--cat-bg": c.bg, "--cat-text": c.text };
};
