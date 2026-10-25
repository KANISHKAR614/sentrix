import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { pickVoice } from "@/lib/speech";
import { renderWithProviders } from "./helpers";
import { Welcome } from "@/components/home/welcome";

describe("welcome page", () => {
  it("offers six languages, three cards and the big button", () => {
    renderWithProviders(<Welcome />);
    for (const name of ["English", "தமிழ்", "ಕನ್ನಡ", "हिन्दी", "മലയാളം", "తెలుగు"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Check a message/ })).toHaveAttribute("href", "/analyze");
    expect(screen.getByRole("link", { name: /Check a shopping offer/ })).toHaveAttribute("href", "/analyze?mode=shopping");
    expect(screen.getByRole("link", { name: /Stay safe/ })).toHaveAttribute("href", "/safety-tips");
    expect(screen.getByRole("link", { name: /Try SENTRIX/ })).toHaveAttribute("href", "/analyze");
  });

  it("shows Listen disabled with a note when the device has no voice", async () => {
    renderWithProviders(<Welcome />); // jsdom has no speech synthesis
    expect(screen.getByRole("button", { name: "Listen" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Voice not available on this device for English"), { timeout: 3000 });
  });

  it("remembers the chosen language", async () => {
    renderWithProviders(<Welcome />);
    await userEvent.click(screen.getByRole("button", { name: "தமிழ்" }));
    expect(window.localStorage.getItem("sentrix-lang")).toBe("ta");
  });
});

describe("pickVoice", () => {
  const voices = [{ lang: "en-US" }, { lang: "ta_IN" }, { lang: "hi-IN" }, { lang: "en-IN" }];
  it("prefers the India variant and accepts underscores", () => {
    expect(pickVoice(voices, "en")).toEqual({ lang: "en-IN" });
    expect(pickVoice(voices, "ta")).toEqual({ lang: "ta_IN" });
  });
  it("returns nothing when the language has no voice", () => expect(pickVoice(voices, "ml")).toBeUndefined());
});
