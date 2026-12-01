// Jest setup. Tests never reach the real Supabase project: env values are
// placeholders and no test creates a network client.
process.env.EXPO_PUBLIC_SUPABASE_URL = "https://example-ref.supabase.co";
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";

// The native date picker has no renderer in Jest. Stand in a plain View that
// keeps the props, so tests can choose a value through onValueChange. The
// Android dialog API stays real (tests spy on it).
jest.mock("@react-native-community/datetimepicker", () => {
  const actual = jest.requireActual("@react-native-community/datetimepicker");
  const { View } = jest.requireActual("react-native");
  function MockDateTimePicker(props: Record<string, unknown>) {
    return jest.requireActual("react").createElement(View, props);
  }
  return { __esModule: true, ...actual, default: MockDateTimePicker };
});
