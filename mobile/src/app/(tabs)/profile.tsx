import { useState } from "react";
import { BuildingNotice } from "@/components/BuildingNotice";
import { Button, PageHeader, Screen } from "@/components/ui";
import { useAuth } from "@/auth/AuthProvider";

export default function ProfileScreen() {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <PageHeader title="Profile" />
      <BuildingNotice title="Profile is on its way" summary="Your details, appearance, notifications, privacy and account settings." />
      {/* Phase 4: sign out is needed now to test authentication. It moves into the Profile screen in Phase 5. */}
      <Button
        variant="outline"
        block
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await signOut();
          setBusy(false);
        }}
      >
        Log out of this device
      </Button>
    </Screen>
  );
}
