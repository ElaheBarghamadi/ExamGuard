import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import AuthForm from "../pages/AuthForm";
import { formatNumber } from "../utils/format";

test("formats numbers with Persian digits", () => {
  expect(formatNumber(123)).toBe("۱۲۳");
});

test("login form renders Persian labels and requires fields", () => {
  render(
    <MemoryRouter>
      <AuthForm mode="login" />
    </MemoryRouter>,
  );
  expect(screen.getByLabelText("ایمیل")).toBeTruthy();
  expect(screen.getByLabelText("رمز عبور")).toBeTruthy();
  expect((screen.getByLabelText("ایمیل") as HTMLInputElement).required).toBe(true);
});
