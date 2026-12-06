// Everything that touches the page.
const BUILD_INFO = { rev: "" };
document.getElementById("out").textContent = "Built " + BUILD_INFO.rev;
document.getElementById("mode").addEventListener("click", () => {
  const r = document.documentElement, dark = r.dataset.theme === "dark" || (!r.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  r.dataset.theme = dark ? "light" : "dark";
});
