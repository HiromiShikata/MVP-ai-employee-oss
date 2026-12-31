import type { Meta, StoryObj } from "@storybook/react-vite";
import { TwoFactorChallengeForm } from "./TwoFactorChallengeForm";

const meta = {
  title: "TwoFactorChallengeForm",
  component: TwoFactorChallengeForm,
} satisfies Meta<typeof TwoFactorChallengeForm>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  args: { pending: false, failure: null, onSubmit: () => {} },
};
