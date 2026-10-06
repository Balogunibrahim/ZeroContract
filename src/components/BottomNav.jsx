import { Home, List, Wallet, Car } from "lucide-react";
import { BottomNavigation } from "./ui";

// Current tabs, now on the design system's BottomNavigation (ZC 030).
// The V2 tab set (Home, Work, Money, Zero, Profile) arrives with the
// screen redesigns; ids are unchanged so App.jsx routing still works.
function ZeroMark() {
  return (
    <span style={{ fontFamily: "var(--zc-font-display)", fontWeight: 700, fontSize: 24, lineHeight: 1 }}>Z</span>
  );
}

const TABS = [
  { id: "home", label: "Home", icon: <Home size={21} /> },
  { id: "planner", label: "Shifts", icon: <List size={21} /> },
  { id: "zero", label: "Zero", icon: <ZeroMark />, prominent: true },
  { id: "money", label: "Money", icon: <Wallet size={21} /> },
  { id: "travel", label: "Travel", icon: <Car size={21} /> },
];

export default function BottomNav({ active, onChange }) {
  return <BottomNavigation items={TABS} active={active} onChange={onChange} />;
}
