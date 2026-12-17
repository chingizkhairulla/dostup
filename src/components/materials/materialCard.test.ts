import { expect, it } from "vitest";
import { downloadMaterialFiles, isDownloadableMaterial, materialCardTitle } from "./materialCard";

it("uses the contents of a text material when its name is blank", () => {
  expect(materialCardTitle({ type: "text", title: "  ", content: "  Первая строка\nВторая строка " }))
    .toBe("Первая строка\nВторая строка");
  expect(materialCardTitle({ type: "text", title: "Тема", content: "Текст" })).toBe("Тема");
});

it("downloads files and uploaded videos and skips the contents of inaccessible folders", () => {
  const materials = [
    { id: "pdf", parent_id: "folder", type: "file", file_url: "file.pdf" },
    { id: "video", parent_id: "folder", type: "video", file_url: "lesson.mov" },
    { id: "embed", parent_id: "folder", type: "video", file_url: "https://youtu.be/example" },
    { id: "locked", parent_id: "folder", type: "folder", file_url: null },
    { id: "hidden-file", parent_id: "locked", type: "file", file_url: "hidden.pdf" },
  ];
  expect(isDownloadableMaterial(materials[2])).toBe(false);
  expect(downloadMaterialFiles(materials, "folder", (item) => item.file_url, (item) => item.id !== "locked"))
    .toEqual(["file.pdf", "lesson.mov"]);
});
