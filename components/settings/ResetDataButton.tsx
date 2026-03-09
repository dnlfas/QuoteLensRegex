"use client";

export function ResetDataButton() {
  return (
    <button
      className="text-sm text-red-600 hover:text-red-800 transition-colors"
      onClick={() => {
        if (
          confirm(
            "This will DELETE ALL quotes and parts from this browser. Are you sure?"
          )
        ) {
          indexedDB.deleteDatabase("QuoteLensDB");
          window.location.reload();
        }
      }}
    >
      Reset all data
    </button>
  );
}
