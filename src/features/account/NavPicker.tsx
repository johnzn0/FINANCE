import { useId } from 'react'
import { Select } from '@/components/ui/Field'
import { enabledDestinations } from '@/components/layout/destinations'
import { saveNavSlots, setSlot, useNavSlots } from '@/lib/navPrefs'

/** Escolha das duas vagas da direita da barra inferior (celular). Vale só neste aparelho. */
export function NavPicker() {
  const slots = useNavSlots()
  const options = enabledDestinations()
  const ids = [useId(), useId()] as const

  return (
    <section aria-labelledby={`${ids[0]}-title`}>
      <h2 id={`${ids[0]}-title`} className="text-lg font-semibold">Barra inferior</h2>
      <p className="mt-1 text-sm text-fog">Escolha o que fica ao lado do botão + no celular. O resto fica no menu do avatar.</p>
      <p className="text-sm text-fog">Vale só neste aparelho.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {([0, 1] as const).map((i) => (
          <div key={i}>
            <label htmlFor={ids[i]} className="block text-sm font-medium">{i === 0 ? 'Primeira vaga' : 'Segunda vaga'}</label>
            <Select
              id={ids[i]}
              className="mt-1.5"
              value={slots[i]}
              onChange={(e) => saveNavSlots(setSlot(slots, i, e.target.value))}
            >
              {options.map((d) => <option key={d.to} value={d.to}>{d.label}</option>)}
            </Select>
          </div>
        ))}
      </div>
    </section>
  )
}
