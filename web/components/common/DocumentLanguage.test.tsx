import { render } from "@testing-library/react";
import { DocumentLanguage } from "./DocumentLanguage";

it("follows the language of the open page", () => {
  document.documentElement.lang = "en";
  const { rerender } = render(<DocumentLanguage locale="vi" />);
  expect(document.documentElement.lang).toBe("vi");
  rerender(<DocumentLanguage locale="ja" />);
  expect(document.documentElement.lang).toBe("ja");
});
