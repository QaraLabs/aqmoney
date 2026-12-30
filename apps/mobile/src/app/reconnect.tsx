import { useNavigation, useRouter } from "expo-router";

import { ConnectScreen } from "#/connect/connect-screen.tsx";

/** The server no longer takes the sign-in: the copy on the phone stays readable behind this. */
export default function Reconnect() {
  const router = useRouter();
  const navigation = useNavigation();
  return (
    <ConnectScreen
      onClose={() => {
        // it may have been pulled down while connecting, and another screen opened since
        if (navigation.isFocused()) {
          router.back();
        }
      }}
    />
  );
}
