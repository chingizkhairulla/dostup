import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAutoSave } from "./useAutoSave";

describe("useAutoSave", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const save = vi.fn(async (_value: string) => {});
    const hook = renderHook(({ value, canSave }) => useAutoSave({ value, canSave, save, delay: 700 }), {
      initialProps: { value: "a", canSave: false },
    });
    return { save, ...hook };
  };

  it("saves once after the typing stops", async () => {
    const { save, rerender } = setup();
    rerender({ value: "ab", canSave: true });
    await act(() => vi.advanceTimersByTimeAsync(400));
    rerender({ value: "abc", canSave: true });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(save).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(save.mock.calls.map(([value]) => value)).toEqual(["abc"]);
  });

  it("does not lose the text when the window closes right after typing", async () => {
    const { save, rerender, unmount } = setup();
    rerender({ value: "ab", canSave: true });
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(save.mock.calls.map(([value]) => value)).toEqual(["ab"]);
  });

  it("saves nothing while the value is not valid", async () => {
    const { save, rerender, unmount } = setup();
    rerender({ value: "", canSave: false });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    unmount();
    expect(save).not.toHaveBeenCalled();
  });
});
