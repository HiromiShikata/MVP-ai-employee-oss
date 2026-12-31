import type { Meta, StoryObj } from "@storybook/react-vite";
import { TwoFactorSettings } from "./TwoFactorSettings";

const meta = {
  title: "TwoFactorSettings",
  component: TwoFactorSettings,
} satisfies Meta<typeof TwoFactorSettings>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  args: {
    setup: null,
    pending: false,
    failure: null,
    message: null,
    onStart: () => {},
    onConfirm: () => {},
    onDisable: () => {},
  },
};
