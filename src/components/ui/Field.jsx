import CustomSelect from './CustomSelect'

const labelClass = 'block text-label font-medium text-soma-clay-deep uppercase'

const controlClass =
  'w-full border-0 border-b border-soma-ink/40 bg-transparent px-0 text-base text-soma-ink transition-[border-color,box-shadow] duration-500 ease-soma focus:border-soma-moss focus:shadow-[0_1px_0_0_var(--color-soma-moss)] focus:outline-none aria-[invalid=true]:border-soma-ink'

const shapes = {
  input: 'mt-1 h-12',
  textarea: 'mt-2 min-h-36 resize-y py-2 leading-[1.7]',
}

// A labelled form control with an underline: label above, message below.
// `as` picks the control: "input" (default), "textarea" or "select".
export default function Field({ id, label, as = 'input', error, hint, children, value, onChange, ...rest }) {
  const messageId = `${id}-message`
  const labelId = `${id}-label`
  const message = error ?? hint

  const Control = as

  return (
    <div>
      <label id={labelId} htmlFor={id} className={labelClass}>
        {label}
      </label>
      {as === 'select' ? (
        <CustomSelect
          id={id}
          ariaLabelledBy={labelId}
          value={value}
          onChange={onChange}
          variant="editorial"
          error={Boolean(error)}
          describedBy={message ? messageId : undefined}
        >
          {children}
        </CustomSelect>
      ) : (
        <div className="relative">
          <Control
            id={id}
            name={id}
            value={value}
            onChange={onChange}
            aria-invalid={error ? true : undefined}
            aria-describedby={message ? messageId : undefined}
            className={`${controlClass} ${shapes[as]}`}
            {...rest}
          >
            {children}
          </Control>
        </div>
      )}
      {message ? (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={`mt-2 text-[0.8125rem] ${error ? 'font-medium text-soma-ink' : 'text-soma-clay-deep'}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  )
}
