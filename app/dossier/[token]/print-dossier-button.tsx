"use client";

export function PrintDossierButton() {
  return (
    <button
      type="button"
      className="button secondary"
      onClick={() => window.print()}
    >
      Print
    </button>
  );
}
