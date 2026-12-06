import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import ToStart from "@/components/ToStart";
import NotFound from "@/pages/NotFound";

const Where = () => { const l = useLocation(); return <p>start{l.pathname}{l.search}{l.hash}</p>; };

describe("404 och inloggningsadresser", () => {
  it("404-sidan är på svenska", () => {
    render(<HelmetProvider><MemoryRouter initialEntries={["/finns-inte"]}><NotFound /></MemoryRouter></HelmetProvider>);
    expect(screen.getByText("Till startsidan")).toBeTruthy();
    expect(screen.queryByText(/Oops|Return to Home/)).toBeNull();
  });
  it("/reset-password skickar till startsidan och behåller återställningstoken", () => {
    render(
      <MemoryRouter initialEntries={["/reset-password?x=1#access_token=abc&type=recovery"]}>
        <Routes><Route path="/" element={<Where />} /><Route path="/reset-password" element={<ToStart />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("start/?x=1#access_token=abc&type=recovery")).toBeTruthy();
  });
});
