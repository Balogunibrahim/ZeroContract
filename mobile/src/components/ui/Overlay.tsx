import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal as RNModal, Pressable, ScrollView, StyleSheet, View, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react-native";
import { fonts, heroOverlay, radius, shadow, space, touch } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useAnnounce } from "@/theme/announce";
import { AppText } from "../AppText";
import { IconButton } from "./Button";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  /** false: no close button, backdrop or back gesture (a step that must finish). */
  dismissible?: boolean;
};

function Dialog({ open, onClose, title, description, children, footer, dismissible = true, sheet }: DialogProps & { sheet: boolean }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const close = () => { if (dismissible) onClose(); };
  return (
    <RNModal visible={open} transparent animationType={sheet ? "slide" : "fade"} onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={[styles.overlay, sheet ? styles.overlaySheet : styles.overlayCentre]}>
        <Pressable
          accessibilityLabel={dismissible ? "Close" : undefined}
          accessibilityRole={dismissible ? "button" : undefined}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={close}
        />
        <View
          accessibilityViewIsModal
          style={[
            sheet ? styles.sheet : styles.dialog,
            { backgroundColor: colors.surface },
            sheet ? shadow.sheet : shadow.float,
            sheet && { paddingBottom: space[6] + insets.bottom },
          ]}
        >
          {sheet ? <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} /> : null}
          <View style={styles.header}>
            <View style={styles.headerText}>
              <AppText variant="h2" accessibilityRole="header">{title}</AppText>
              {description ? <AppText variant="small" muted>{description}</AppText> : null}
            </View>
            {dismissible ? (
              <IconButton label="Close" variant="ghost" onPress={onClose}>
                <X size={20} color={colors.text} />
              </IconButton>
            ) : null}
          </View>
          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </RNModal>
  );
}

/** Centred dialog for short confirmations and decisions. */
export function Modal(props: DialogProps) {
  return <Dialog {...props} sheet={false} />;
}

/** Bottom sheet for forms, pickers and details. */
export function Sheet(props: DialogProps) {
  return <Dialog {...props} sheet />;
}

// ---- Toasts ----------------------------------------------------------------

type ToastTone = "default" | "success" | "danger";
type ToastAction = { label: string; run: () => void };
type ToastItem = { id: number; tone: ToastTone; message: string; action?: ToastAction };

/** One toast: deep green, icon, message, optional action and close. */
export function Toast({ tone = "default", message, action, onClose }: { tone?: ToastTone; message: string; action?: ToastAction; onClose?: () => void }) {
  const { colors } = useTheme();
  const Icon = tone === "success" ? CheckCircle2 : tone === "danger" ? AlertCircle : Info;
  useAnnounce(message);
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: colors.hero }, shadow.float]}>
      <Icon size={18} color={tone === "danger" ? heroOverlay.dangerIcon : colors.gold} />
      <View style={styles.toastBody}>
        <AppText variant="small" style={{ color: colors.onHero }}>{message}</AppText>
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.run} style={[styles.toastAction, { borderColor: colors.onHero }]}>
            <AppText variant="small" style={{ color: colors.onHero, fontFamily: fonts.bodySemibold }}>{action.label}</AppText>
          </Pressable>
        ) : null}
      </View>
      {onClose ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onClose} style={styles.toastClose}>
          <X size={18} color={colors.onHeroMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

type ToastApi = { show: (message: string, options?: { tone?: ToastTone; action?: ToastAction; duration?: number }) => void };
const ToastContext = createContext<ToastApi>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

/** Shows toasts above the tab bar. Wrap the app once. */
export function ToastProvider({ children, bottomOffset = 72 }: { children: ReactNode; bottomOffset?: number }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const insets = useSafeAreaInsets();

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback<ToastApi["show"]>((message, { tone = "default", action, duration = 5000 } = {}) => {
    const id = nextId.current++;
    setItems((list) => [...list.slice(-2), { id, tone, message, action }]);
    timers.current.set(id, setTimeout(() => dismiss(id), action ? Math.max(duration, 8000) : duration));
  }, [dismiss]);

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <View pointerEvents="box-none" style={[styles.toastRegion, { bottom: bottomOffset + insets.bottom }]}>
        {items.map((t) => (
          <Toast
            key={t.id}
            tone={t.tone}
            message={t.message}
            action={t.action && { label: t.action.label, run: () => { t.action!.run(); dismiss(t.id); } }}
            onClose={() => dismiss(t.id)}
          />
        ))}
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  overlayCentre: { justifyContent: "center", padding: space[5] },
  overlaySheet: { justifyContent: "flex-end" },
  dialog: { borderRadius: radius.sheet, padding: space[6], maxHeight: "85%", width: "100%", maxWidth: 420, alignSelf: "center" },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: space[3], paddingHorizontal: space[5], maxHeight: "92%" },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: space[4], opacity: 0.6 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space[3], marginBottom: space[4] },
  headerText: { flex: 1, gap: space[2] },
  body: { flexGrow: 0 },
  footer: { gap: space[2], marginTop: space[6] },
  toastRegion: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: space[2], paddingHorizontal: space[5] },
  toast: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    paddingLeft: space[4],
    paddingRight: space[2],
    borderRadius: radius.control,
  },
  toastBody: { flex: 1, gap: space[2] },
  toastAction: { minHeight: touch, paddingHorizontal: space[4], borderWidth: 1, borderRadius: radius.sm, alignSelf: "flex-start", justifyContent: "center" },
  toastClose: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
});
