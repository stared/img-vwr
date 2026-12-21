import { registerCommand } from "../../registry/commands";
import { settingsStore } from "../../state/settingsStore";
import "./theme.css";

export function registerChristmasTheme() {
  const settings = settingsStore(
    "imgvwr.theme",
    { christmas: "seasonal" },
    { christmas: ["seasonal", "on", "off"] },
    { christmas: "christmas" },
  );
  const december = new Date().getMonth() === 11;
  const apply = ({ christmas }: { christmas: string }) => {
    document.documentElement.classList.toggle(
      "christmas",
      christmas === "seasonal" ? december : christmas === "on",
    );
  };
  apply(settings.getState());
  settings.subscribe(apply);

  registerCommand({
    id: "theme.christmas",
    title: "Toggle Christmas Theme",
    keywords: ["xmas", "holiday", "winter", "appearance"],
    input: null,
    menus: [],
    when: () => true,
    run: () => {
      const enable = !document.documentElement.classList.contains("christmas");
      settings.setState({ christmas: enable === december ? "seasonal" : enable ? "on" : "off" });
    },
  });
}
