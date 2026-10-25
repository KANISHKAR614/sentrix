import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nav, renderWithProviders } from "./helpers";
import { messageResult, shoppingResult } from "./fixtures";

const api = vi.hoisted(() => ({ analyze: vi.fn(), shoppingCheck: vi.fn(), extractFile: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), ...api, getHealth: vi.fn(async () => ({ ocr_available: true })) }));

import { AnalyzeView } from "@/components/app/analyze-view";
import { openInAnalyze, shoppingItem } from "@/lib/history";

const panel = (kind: "message" | "shopping") => document.querySelector(`[data-check="${kind}"]`) as HTMLElement;
const input = (kind: "message" | "shopping") => document.getElementById(`sx-${kind}-input`) as HTMLTextAreaElement;
const submit = (kind: "message" | "shopping") => panel(kind).querySelector('button[type="submit"]') as HTMLButtonElement;
const clearBtn = (kind: "message" | "shopping") =>
  Array.from(panel(kind).querySelectorAll("button")).find((b) => b.textContent?.includes("Clear")) as HTMLButtonElement;

beforeEach(() => {
  nav.search = "";
  api.analyze.mockReset().mockResolvedValue(messageResult);
  api.shoppingCheck.mockReset().mockResolvedValue(shoppingResult());
  api.extractFile.mockReset();
});

async function view() {
  renderWithProviders(<AnalyzeView />);
  await waitFor(() => expect(input("message")).toBeInTheDocument());
}

describe("Analyze state hygiene", () => {
  it("disables Analyze without input and enables it with text", async () => {
    await view();
    expect(submit("message")).toBeDisabled();
    await userEvent.type(input("message"), "hello there");
    expect(submit("message")).toBeEnabled();
  });

  it("Clear resets the text, sender, result and focuses the input", async () => {
    await view();
    await userEvent.type(input("message"), "Your KYC expires today");
    await userEvent.type(document.getElementById("sx-message-sender") as HTMLInputElement, "AX-HDFCBK");
    await userEvent.click(submit("message"));
    await screen.findByTestId("message-result");
    await userEvent.click(clearBtn("message"));
    expect(screen.queryByTestId("message-result")).not.toBeInTheDocument();
    expect(input("message").value).toBe("");
    expect((document.getElementById("sx-message-sender") as HTMLInputElement).value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(input("message")));
  });

  it("does not submit twice while loading", async () => {
    let resolve: (v: unknown) => void = () => {};
    api.analyze.mockImplementation(() => new Promise((r) => { resolve = r; }));
    await view();
    await userEvent.type(input("message"), "hello there");
    fireEvent.submit(submit("message").form!);
    await waitFor(() => expect(api.analyze).toHaveBeenCalledTimes(1));
    fireEvent.submit(submit("message").form!);
    await new Promise((r) => setTimeout(r, 50));
    expect(api.analyze).toHaveBeenCalledTimes(1);
    await act(async () => resolve(messageResult));
  });
});

describe("Message / Shopping switch", () => {
  it("keeps a separate input and result per mode and puts the mode in the URL", async () => {
    await view();
    await userEvent.type(input("message"), "Your KYC expires today");
    await userEvent.click(submit("message"));
    await screen.findByTestId("message-result");

    await userEvent.click(screen.getByRole("radio", { name: /Shopping offer/ }));
    expect(nav.search).toBe("mode=shopping");
    expect(panel("shopping")).toBeVisible();
    expect(panel("message")).not.toBeVisible();
    expect(input("shopping").value).toBe("");
    // never a message result under Shopping
    expect(panel("shopping").querySelector('[data-testid="message-result"]')).toBeNull();
    // offer to reuse the message text
    await userEvent.click(screen.getByTestId("use-other"));
    expect(input("shopping").value).toBe("Your KYC expires today");
    await userEvent.click(submit("shopping"));
    await screen.findByTestId("shopping-result");

    await userEvent.click(screen.getByRole("radio", { name: /^Message$/ }));
    expect(nav.search).toBe("");
    expect(panel("message")).toBeVisible();
    expect(panel("message").querySelector('[data-testid="message-result"]')).not.toBeNull();
    expect(panel("message").querySelector('[data-testid="shopping-result"]')).toBeNull();
  });

  it("opens in Shopping mode from ?mode=shopping", async () => {
    nav.search = "mode=shopping";
    await view();
    expect(panel("shopping")).toBeVisible();
    expect(panel("message")).not.toBeVisible();
  });
});

describe("Couldn't read the offer", () => {
  it("replaces the verdict when neither product nor price was found", async () => {
    api.shoppingCheck.mockResolvedValue(shoppingResult({ verdict: "ok", score: 0, main: "ok", product: null, brand: null, price: null, reference: null }));
    nav.search = "mode=shopping";
    await view();
    await userEvent.type(input("shopping"), "17:08 2 devices 89");
    await userEvent.click(submit("shopping"));
    expect(await screen.findByTestId("offer-unreadable")).toBeInTheDocument();
    expect(screen.queryByTestId("shopping-card")).not.toBeInTheDocument();
    // typed product + price are checked again, in front of the original text
    await userEvent.type(screen.getByRole("textbox", { name: /Product/ }), "Puma shoes");
    await userEvent.type(screen.getByRole("textbox", { name: /Price/ }), "549");
    await userEvent.click(screen.getByRole("button", { name: /Check again/ }));
    await waitFor(() => expect(api.shoppingCheck).toHaveBeenLastCalledWith("Puma shoes\n₹549\n17:08 2 devices 89", undefined));
  });

  it("keeps the verdict but asks for the price when only the price is missing", async () => {
    api.shoppingCheck.mockResolvedValue(shoppingResult({ verdict: "ok", score: 0, main: "ok", price: null, ratio: null }));
    nav.search = "mode=shopping";
    await view();
    await userEvent.type(input("shopping"), "Apple iPhone 17 sealed");
    await userEvent.click(submit("shopping"));
    expect(await screen.findByTestId("simple-headline")).toHaveTextContent("No warning signs found.");
    expect(screen.getByTestId("offer-fix")).toHaveTextContent("We couldn't read the price");
  });

  it("asks for the product when the price is known but the product is not", async () => {
    api.shoppingCheck.mockResolvedValue(shoppingResult({ verdict: "ok", score: 0, main: "ok", product: null, brand: null, reference: null, price: 400 }));
    nav.search = "mode=shopping";
    await view();
    await userEvent.type(input("shopping"), "Earbuds 82% off ₹400");
    await userEvent.click(submit("shopping"));
    expect(await screen.findByTestId("offer-fix")).toHaveTextContent("We couldn't tell what product this is");
    expect(screen.getByTestId("simple-headline")).toHaveTextContent("No warning signs found.");
  });
});

describe("History reopening", () => {
  it("reopens a message result in Message mode", async () => {
    nav.search = openInAnalyze({ ...messageResult, mode: "message" }).split("?")[1] ?? "";
    await view();
    expect(panel("message")).toBeVisible();
    expect(await screen.findByTestId("message-result")).toBeInTheDocument();
  });

  it("reopens a shopping result in Shopping mode", async () => {
    nav.search = openInAnalyze(shoppingItem(shoppingResult())).split("?")[1] ?? "";
    expect(nav.search).toBe("mode=shopping");
    await view();
    expect(panel("shopping")).toBeVisible();
    expect(await screen.findByTestId("shopping-result")).toBeInTheDocument();
    expect(panel("message").querySelector('[data-testid="shopping-result"]')).toBeNull();
  });
});

describe("Unreadable screenshot and Remove", () => {
  const extracted = (text: string, conf: number) => ({
    text, source_type: "image", ocr_used: true, ocr_confidence: conf, low_confidence: conf < 70, ocr_lang: "eng",
    detected_language: "en", sender: null, sender_type: null, removed: [], pages: null, warnings: [],
  });

  async function upload() {
    await userEvent.click(within(panel("message")).getByRole("tab", { name: /Screenshot/ }));
    const file = new File(["png"], "shot.png", { type: "image/png" });
    await userEvent.upload(panel("message").querySelector('input[type="file"]') as HTMLInputElement, file);
  }

  it("says it couldn't read a screenshot instead of giving a verdict", async () => {
    api.extractFile.mockResolvedValue(extracted("17:08 2 devices 89", 31));
    await view();
    await upload();
    expect(await screen.findByTestId("unreadable-file")).toBeInTheDocument();
    expect(submit("message")).toBeDisabled();
  });

  it("Remove on the file clears its text and its result", async () => {
    api.extractFile.mockResolvedValue(extracted("Your SBI KYC expires today, update now at the link below to avoid a block.", 88));
    await view();
    await upload();
    await waitFor(() => expect(submit("message")).toBeEnabled());
    await userEvent.click(submit("message"));
    await screen.findByTestId("message-result");
    await userEvent.click(within(panel("message")).getByRole("button", { name: /Remove/ }));
    expect(screen.queryByTestId("message-result")).not.toBeInTheDocument();
  });
});
