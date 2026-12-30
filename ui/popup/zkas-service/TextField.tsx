import {
  createContext,
  useContext,
  type InputHTMLAttributes,
  type Ref,
} from "react";

/**
 * True inside one of this page's action sheets. A context, not a prop: the
 * access token section reaches the page as a ready-made node.
 */
export const InSheetContext = createContext(false);

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "id"> {
  id: string;
  label: string;
  /** For callers that read the value themselves instead of holding it in state. */
  inputRef?: Ref<HTMLInputElement>;
}

/** Label and input, styled like the recipient field on the Send page. */
export default function TextField({
  id,
  label,
  inputRef,
  ...inputProps
}: TextFieldProps) {
  const inSheet = useContext(InSheetContext);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-base font-medium text-white">
        {label}
      </label>
      <input
        {...inputProps}
        id={id}
        ref={inputRef}
        // A sheet is daintree-800 itself, so the field darkens there to stay
        // visible, as in the Custom RPC sheet.
        className={`w-full rounded-lg border border-daintree-700 px-4 py-3 text-sm text-white placeholder-daintree-400 ring-0 focus:border-daintree-400 focus:ring-0 disabled:opacity-60 ${
          inSheet ? "bg-icy-blue-950" : "bg-daintree-800"
        }`}
      />
    </div>
  );
}
