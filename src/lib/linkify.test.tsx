import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { linkify } from "./linkify";

const links = (text: string) => {
  const { container } = render(<div>{linkify(text)}</div>);
  expect(container.textContent).toBe(text);
  return [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
};

describe("linkify", () => {
  it("makes web addresses clickable and keeps the text as typed", () => {
    expect(links("Это ссылка на вступление в нашу группу: https://t.me/+abc")).toEqual(["https://t.me/+abc"]);
    expect(links("Смотри (https://a.kz/x). И http://b.kz!")).toEqual(["https://a.kz/x", "http://b.kz/"]);
  });

  it("leaves everything else as plain text", () => {
    expect(links('javascript:alert(1) <img src=x onerror="1">')).toEqual([]);
  });
});
