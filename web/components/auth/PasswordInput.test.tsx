import { fireEvent, render, screen } from "@testing-library/react";
import { PasswordInput } from "./PasswordInput";

jest.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

describe("PasswordInput", () => {
  it("accepts typing when the parent does not pass a value back", () => {
    render(<PasswordInput label="Current" name="currentPassword" />);
    const field = screen.getByLabelText("Current");
    fireEvent.change(field, { target: { value: "Abcdefg1" } });
    expect(field).toHaveValue("Abcdefg1");
    expect(screen.getAllByText("password.met")).toHaveLength(4);
  });

  it("shows the value the parent passes", () => {
    render(
      <PasswordInput label="New" value="abc" onChange={() => undefined} />,
    );
    expect(screen.getByLabelText("New")).toHaveValue("abc");
  });
});
