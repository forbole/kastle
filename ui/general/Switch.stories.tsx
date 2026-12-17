import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import Switch from "./Switch";

const meta: Meta<typeof Switch> = {
  title: "General/Switch",
  component: Switch,
  decorators: [
    (Story) => (
      <div className="flex w-[340px] gap-4 bg-icy-blue-950 p-4 font-sans">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Switch>;

export const ShownHidden: Story = {
  render: () => {
    function Wrapper() {
      const [a, setA] = useState(true);
      const [b, setB] = useState(false);
      return (
        <>
          <Switch checked={a} onChange={setA} label="Show KASPY" />
          <Switch checked={b} onChange={setB} label="Show NACHO" />
          <Switch checked disabled onChange={() => {}} label="Disabled" />
        </>
      );
    }
    return <Wrapper />;
  },
};

/** On a lighter row (bg-white/10) the off track is lifted so it stays visible. */
export const OnRow: Story = {
  render: () => {
    function Wrapper() {
      const [a, setA] = useState(false);
      const [b, setB] = useState(true);
      return (
        <div className="flex gap-4 rounded-xl border border-daintree-700 bg-white/10 p-4">
          <Switch checked={a} onChange={setA} label="Off" tone="onRow" />
          <Switch checked={b} onChange={setB} label="On" tone="onRow" />
        </div>
      );
    }
    return <Wrapper />;
  },
};
