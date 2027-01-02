import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/contexts/LanguageContext";
import EmailCodeScreen from "./EmailCodeScreen";

it("sends the same code again after a digit is retyped", () => {
  const onVerify = vi.fn().mockResolvedValue(undefined);
  render(
    <LanguageProvider>
      <EmailCodeScreen email="ann@example.com" onVerify={onVerify} onResend={vi.fn()} />
    </LanguageProvider>,
  );
  const inputs = screen.getAllByRole("textbox");
  inputs.forEach((input, index) => fireEvent.change(input, { target: { value: String(index + 1) } }));
  expect(onVerify).toHaveBeenCalledTimes(1);

  const last = inputs[inputs.length - 1];
  fireEvent.change(last, { target: { value: "" } });
  fireEvent.change(last, { target: { value: String(inputs.length) } });
  expect(onVerify).toHaveBeenCalledTimes(2);
  expect(onVerify.mock.calls[1]).toEqual(onVerify.mock.calls[0]);
});
