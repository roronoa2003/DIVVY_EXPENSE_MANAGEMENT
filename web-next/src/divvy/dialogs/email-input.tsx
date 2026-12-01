'use client';

import { useState } from 'react';

import Chip from '@mui/material/Chip';
import TextField from '@mui/material/TextField';
import Autocomplete from '@mui/material/Autocomplete';

import { isEmail } from '../format';

// ----------------------------------------------------------------------

/** Free-form email chips: type an address and press Enter, comma or space; paste a list to add many. */
export function EmailInput({
  value,
  onChange,
  label = 'Email addresses',
  helperText,
}: {
  value: string[];
  onChange: (emails: string[]) => void;
  label?: string;
  helperText?: string;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const commit = (raw: string) => {
    const parts = raw.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    const bad = parts.filter((p) => !isEmail(p));
    const good = parts.filter((p) => isEmail(p) && !value.includes(p));
    if (good.length) onChange([...value, ...good].slice(0, 20));
    setError(bad.length ? `Not a valid email: ${bad.join(', ')}` : '');
    setText(bad.join(' '));
  };

  return (
    <Autocomplete
      multiple
      freeSolo
      options={[]}
      value={value}
      inputValue={text}
      onInputChange={(_, v, reason) => {
        if (reason === 'reset') return;
        if (/[\s,;]$/.test(v)) commit(v);
        else setText(v);
      }}
      onChange={(_, v) => {
        const list = (v as string[]).map((x) => x.trim().toLowerCase());
        const last = list[list.length - 1];
        if (last && !isEmail(last)) {
          setError(`Not a valid email: ${last}`);
          setText(last);
          return;
        }
        setError('');
        onChange([...new Set(list)].slice(0, 20));
      }}
      renderTags={(v, getItemProps) =>
        v.map((o, i) => {
          const { key, ...p } = getItemProps({ index: i });
          return <Chip key={key} size="small" label={o} {...p} />;
        })
      }
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={value.length ? '' : 'name@example.com'}
          error={!!error}
          helperText={error || helperText}
          onBlur={() => commit(text)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (/[\s,;]/.test(pasted.trim())) {
              e.preventDefault();
              commit(pasted);
            }
          }}
          inputProps={{ ...params.inputProps, 'aria-label': label }}
        />
      )}
    />
  );
}
