import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import TextField, { type TextFieldProps } from "./TextField";

function Interactive(props: TextFieldProps) {
  const [value, setValue] = useState(String(props.value ?? ""));
  return (
    <TextField
      {...props}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}

const meta: Meta<typeof TextField> = {
  title: "Popup/ZKasService/TextField",
  component: TextField,
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans">
        <Story />
      </div>
    ),
  ],
  render: (args) => <Interactive {...args} />,
  args: {
    id: "service-url",
    label: "Wallet service URL",
    placeholder: "https://service.example",
  },
};
export default meta;

type Story = StoryObj<typeof TextField>;

export const Empty: Story = {};

export const Filled: Story = { args: { value: "https://service.example" } };

export const Disabled: Story = { args: { disabled: true } };
