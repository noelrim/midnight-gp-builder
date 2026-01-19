export function Icon({ name, className }) {
  const props = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  switch (name) {
    case "plus":
      return (
        <svg {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "group":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="7" height="7" rx="1.5" />
          <rect x="14" y="4" width="7" height="7" rx="1.5" />
          <rect x="8.5" y="13" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "sheet":
      return (
        <svg {...props}>
          <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
          <path d="M14 3v5h5" />
        </svg>
      );
    case "upload":
      return (
        <svg {...props}>
          <path d="M12 3v12" />
          <path d="M7 8l5-5 5 5" />
          <path d="M4 21h16" />
        </svg>
      );
    case "mermaid":
      return (
        <svg {...props}>
          <path d="M4 6h7M13 6h7M4 12h7M13 12h7M4 18h7M13 18h7" />
        </svg>
      );
    case "folder":
      return (
        <svg {...props}>
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </svg>
      );
    case "login":
      return (
        <svg {...props}>
          <path d="M10 17l5-5-5-5" />
          <path d="M15 12H4" />
          <path d="M20 4v16" />
        </svg>
      );
    case "copy":
      return (
        <svg {...props}>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <rect x="4" y="4" width="11" height="11" rx="2" />
        </svg>
      );
    case "download":
      return (
        <svg {...props}>
          <path d="M12 3v12" />
          <path d="M7 10l5 5 5-5" />
          <path d="M5 21h14" />
        </svg>
      );
    case "actor":
      return (
        <svg {...props}>
          <path d="M20 21a8 8 0 0 0-16 0" />
          <circle cx="12" cy="8" r="4" />
        </svg>
      );
    case "surface":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="4" rx="1.5" />
          <rect x="3" y="10" width="18" height="4" rx="1.5" />
          <rect x="3" y="16" width="18" height="4" rx="1.5" />
        </svg>
      );
    case "gp":
      return (
        <svg {...props}>
          <path d="M4 19h16" />
          <path d="M6 17c2-7 5-10 12-12" />
          <circle cx="6" cy="17" r="1.5" />
          <circle cx="18" cy="5" r="1.5" />
        </svg>
      );
    case "journey":
      return (
        <svg {...props}>
          <path d="M4 19c3-6 7-9 12-12" />
          <path d="M16 7l4-1-1 4" />
          <circle cx="4" cy="19" r="1.6" />
          <path d="M14 11c0-2.2 1.8-4 4-4" />
        </svg>
      );
    case "pin":
      return (
        <svg {...props}>
          <path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z" />
          <circle cx="12" cy="11" r="2.5" />
        </svg>
      );
    case "graph":
      return (
        <svg {...props}>
          <circle cx="5" cy="7" r="2" />
          <circle cx="19" cy="7" r="2" />
          <circle cx="12" cy="17" r="2" />
          <path d="M7 7h10" />
          <path d="M6 9l5 6" />
          <path d="M18 9l-5 6" />
        </svg>
      );
    case "scenario":
      return (
        <svg {...props}>
          <path d="M4 6h6v6H4zM14 6h6v6h-6zM9 12h6v6H9z" />
        </svg>
      );
    default:
      return null;
  }
}
