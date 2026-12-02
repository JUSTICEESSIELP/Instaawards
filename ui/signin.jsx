import React from "react";
import { createRoot } from "react-dom/client";
import { Button, MantineProvider, NativeSelect, Stack, Text, Title, createTheme } from "@mantine/core";
import "@mantine/core/styles/default-css-variables.layer.css";
import "@mantine/core/styles/global.layer.css";
import "@mantine/core/styles/UnstyledButton.layer.css";
import "@mantine/core/styles/Button.layer.css";
import "@mantine/core/styles/Input.layer.css";
import "@mantine/core/styles/Combobox.layer.css";
import "@mantine/core/styles/Stack.layer.css";
import "@mantine/core/styles/Text.layer.css";
import "@mantine/core/styles/Title.layer.css";

const roles = [
  { value: "head", label: "Head of chapters" },
  { value: "lead", label: "Chapter lead" },
  { value: "builder", label: "Funded builder" },
];

const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
  fontFamily: '"DM Sans", system-ui, sans-serif',
  headings: { fontFamily: '"Space Grotesk", sans-serif' },
});

function SignInForm({ role, lead, chapters }) {
  return (
    <Stack gap="lg" className="signin-form-content">
      <div>
        <span className="signin-provider">
          <img src="discord-mark.svg" alt="" width="28" height="21" />
        </span>
        <Title order={1} className="signin-title">Sign in with Discord</Title>
        <Text className="signin-description">Choose a demo role to see where sign-in takes you.</Text>
      </div>
      <Stack component="form" id="signin-form" gap="md">
        <NativeSelect id="signin-role" name="role" label="Preview role" data={roles} defaultValue={role} size="md" />
        <div id="signin-chapter" hidden={role !== "lead"}>
          <NativeSelect name="lead" label="Chapter" data={chapters} defaultValue={lead} size="md" />
        </div>
        <Button
          type="submit"
          className="signin-submit"
          fullWidth
          size="md"
          color="#4954d0"
          leftSection={<img src="discord-mark-white.svg" alt="" width="19" height="14" />}
        >
          Continue in demo
        </Button>
      </Stack>
    </Stack>
  );
}

export function mountSignIn(container, props) {
  const root = createRoot(container);
  root.render(
    <MantineProvider
      theme={theme}
      forceColorScheme="light"
      cssVariablesSelector="#signin-panel"
      getRootElement={() => container}
      withGlobalClasses={false}
    >
      <SignInForm {...props} />
    </MantineProvider>
  );
  return () => root.unmount();
}
