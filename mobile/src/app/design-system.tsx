// Development only preview of every design system component, for review
// and screenshots. Not reachable in production builds (redirects home).
// Open it in a dev build with the URL zerocontract://design-system.
// Values below are sample props to show each state; they are not user data.
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { CalendarDays, Plus, Settings } from "lucide-react-native";
import {
  AppText, Badge, Button, Card, Chip, EmptyState, ErrorState, IconButton, Input, ListRow, LoadingBlock, Metric, Modal,
  MoneyDisplay, MoneyInput, OfflineBanner, PageHeader, SectionHeader, Select, Sheet, Skeleton, StatCard, StatusChip, Textarea, useToast,
} from "@/components/ui";
import { pageX, sectionGap, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export function DesignSystemGallery() {
  const { colors } = useTheme();
  const toast = useToast();
  const [chip, setChip] = useState("week");
  const [region, setRegion] = useState<"rest_of_uk" | "scotland" | null>(null);
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState(false);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.page}>
      <PageHeader eyebrow="Zero Contract" title="Design system" />
      <AppText variant="small" muted>Sample props only, to preview each component and state.</AppText>

      <View style={styles.section}>
        <SectionHeader title="Typography" />
        <AppText variant="display">Display</AppText>
        <AppText variant="h1">Heading 1</AppText>
        <AppText variant="h2">Heading 2</AppText>
        <AppText variant="h3">Heading 3</AppText>
        <AppText>Body text in Inter, 16pt.</AppText>
        <AppText variant="small" muted>Small muted text.</AppText>
        <AppText variant="label" muted>Eyebrow label</AppText>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Buttons" />
        <Button raised>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline" iconLeft={<Plus size={18} color={colors.accentText} />}>Outline with icon</Button>
        <Button variant="tertiary">Tertiary</Button>
        <Button variant="danger">Delete</Button>
        <Button loading>Saving</Button>
        <Button disabled>Disabled</Button>
        <Button size="lg" block>Large, full width</Button>
        <View style={styles.row}>
          <IconButton label="Settings"><Settings size={20} color={colors.text} /></IconButton>
          <IconButton label="Calendar" variant="ghost"><CalendarDays size={20} color={colors.text} /></IconButton>
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Cards and money" />
        <StatCard label="This week" value={<MoneyDisplay amount={312.4} size="lg" />} caption="24.5h worked" />
        <Card variant="hero">
          <View style={{ gap: space[3] }}>
            <AppText variant="label">Take home</AppText>
            <MoneyDisplay amount={1234.5} size="xl" estimated wholePounds />
            <View style={styles.row}>
              <Metric label="Hours" value="38.5h" />
              <Metric label="Shifts" value="5" />
            </View>
            <Button variant="onHero">See breakdown</Button>
          </View>
        </Card>
        <Card variant="tint"><AppText>Tint card for gentle emphasis.</AppText></Card>
        <View style={styles.row}>
          <MoneyDisplay amount={-12.4} size="md" tone="auto" />
          <MoneyDisplay amount={5} size="md" tone="auto" signed />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Badges and chips" />
        <View style={styles.wrap}>
          {(["upcoming", "today", "paid", "unpaid", "overdue", "estimated", "matched", "difference", "plus"] as const).map((s) => (
            <StatusChip key={s} status={s} />
          ))}
          <Badge tone="info">Info</Badge>
        </View>
        <View style={styles.wrap}>
          {[["week", "This week"], ["month", "This month"], ["year", "Tax year"]].map(([v, l]) => (
            <Chip key={v} selected={chip === v} onPress={() => setChip(v!)}>{l!}</Chip>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Forms" />
        <Input label="First name" placeholder="Your first name" autoComplete="given-name" />
        <Input label="Email" error="Enter an email address like name@example.com." />
        <MoneyInput label="Hourly rate" hint="Before tax." warning="That's higher than most hourly rates. Check it's right." />
        <Select
          label="Tax region"
          value={region}
          onChange={setRegion}
          options={[
            { value: "rest_of_uk", label: "England, Wales or Northern Ireland" },
            { value: "scotland", label: "Scotland" },
          ]}
        />
        <Textarea label="Notes" optional placeholder="Anything to remember about this shift" />
        <Input label="Disabled" value="Can't be changed" editable={false} />
      </View>

      <View style={styles.section}>
        <SectionHeader title="Lists" />
        <Card padding="compact">
          <ListRow title="Appearance" value="System" onPress={() => {}} />
          <ListRow title="Privacy policy" onPress={() => {}} />
          <ListRow title="Delete account" destructive divider={false} onPress={() => {}} />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Loading" />
        <Skeleton variant="text" lines={3} />
        <Skeleton height={72} />
        <LoadingBlock label="Loading your shifts" />
      </View>

      <View style={styles.section}>
        <SectionHeader title="States" />
        <Card><EmptyState icon={<CalendarDays size={26} color={colors.accentText} />} title="Add your first shift" description="Log a shift to see what you've earned." action={<Button>Add shift</Button>} /></Card>
        <Card><ErrorState offline onRetry={() => {}} /></Card>
        <OfflineBanner />
      </View>

      <View style={styles.section}>
        <SectionHeader title="Overlays" />
        <Button variant="outline" onPress={() => setSheet(true)}>Open sheet</Button>
        <Button variant="outline" onPress={() => setModal(true)}>Open modal</Button>
        <Button variant="outline" onPress={() => toast.show("Shift saved", { tone: "success" })}>Show toast</Button>
      </View>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Sheet" description="For forms, pickers and details." footer={<Button block onPress={() => setSheet(false)}>Done</Button>}>
        <AppText>Sheet content scrolls between a fixed header and footer.</AppText>
      </Sheet>
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Delete this shift?"
        description="This can't be undone."
        footer={
          <>
            <Button variant="danger" block onPress={() => setModal(false)}>Delete shift</Button>
            <Button variant="tertiary" block onPress={() => setModal(false)}>Cancel</Button>
          </>
        }
      />
    </ScrollView>
  );
}

export default function DesignSystemRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  return <DesignSystemGallery />;
}

const styles = StyleSheet.create({
  page: { padding: pageX, paddingBottom: space[12], gap: sectionGap },
  section: { gap: space[3] },
  row: { flexDirection: "row", gap: space[4], alignItems: "center", flexWrap: "wrap" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
