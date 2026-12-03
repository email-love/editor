import { useContext, useEffect, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Image as ImageIcon, Link2, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'
import { ADVANCED_KINDS, SOCIAL_DEFAULT_NETWORKS, SOCIAL_NETWORKS, SOCIAL_STYLES, createAdvancedContent, normalizeContent, socialIconUrl, socialLink, NAVBAR_MAX_LINKS } from '../../../../../shared/edsContent.mjs'
import { EditorTools } from './fields'
import { ColorInput } from '../ColorPicker'
import { SpacingField } from '../../ui/SpacingInput'
import ProductFeedSettings from './ProductFeedSettings'

// URLs and code need to remain editable while the user is halfway through typing.
// Commit on blur (or Enter), so validation never eats an incomplete value.
function CommitInput({ value = '', onCommit, multiline = false, ...props }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => { setDraft(value) }, [value])
  const commit = () => {
    if (draft === value) return
    const normalized = onCommit(draft)
    if (typeof normalized === 'string') setDraft(normalized)
  }
  const shared = { ...props, value: draft, onChange: event => setDraft(event.target.value), onBlur: commit,
    onKeyDown: event => { if (!multiline && event.key === 'Enter') { event.preventDefault(); commit() } } }
  return multiline ? <textarea {...shared} /> : <input type="text" {...shared} />
}

function Input({ label, children, hint }) {
  return <label className="eds-advanced-input"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}

// The networks a Social block can show, with Builder's hosted icons in four styles.
function SocialSettings({ content, onChange, structural }) {
  const tools = useContext(EditorTools)
  const base = typeof window === 'undefined' ? '' : window.location.origin
  const links = content.links || []
  const style = content.style || (links.some(link => link.network) ? 'color' : null)
  const [open, setOpen] = useState(null) // the link showing its icon and name options
  const [adding, setAdding] = useState(false)
  const setLink = (index, patch) => onChange({ ...content, links: links.map((link, i) => i === index ? { ...link, ...patch } : link) })
  const move = (index, delta) => { const next = [...links]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; onChange({ ...content, links: next }); setOpen(null) }
  // A Social block from before icons: its links have names but no network, so nothing to draw.
  const legacy = !content.style && !links.some(link => link.network)
  const networkNamed = label => SOCIAL_NETWORKS.find(item => [item.label.toLowerCase(), item.key].includes(String(label || '').trim().toLowerCase()))
  // Links named after a network take its icon (keeping their address); an untouched old
  // placeholder becomes the usual set; anything else stays as it is.
  const withIcons = (list, nextStyle) => list.every(link => !link.url?.trim() && !link.icon)
    ? SOCIAL_DEFAULT_NETWORKS.map(network => socialLink(network, nextStyle, base))
    : list.map(link => { const named = !link.network && !link.icon && networkNamed(link.label); return named ? { ...link, network: named.key, icon: socialIconUrl(base, nextStyle, named.key) } : link })
  // A new style swaps every standard icon; icons someone replaced stay theirs.
  const setStyle = next => onChange({ ...content, style: next, ...(legacy && content.size < 28 ? { size: 32 } : {}), links: (legacy ? withIcons(links, next) : links).map(link => link.network && !link.customIcon ? { ...link, icon: socialIconUrl(base, next, link.network) } : link) })
  const add = network => {
    setAdding(false)
    onChange({ ...content, links: [...links, network ? socialLink(network, style || 'color', base) : { label: 'Social profile', url: '', icon: '' }] })
    setOpen(network ? null : links.length)
  }
  const replaceIcon = (index, src) => src && setLink(index, { icon: src, customIcon: true })
  const resetIcon = index => { const link = links[index]; setLink(index, { icon: link.network ? socialIconUrl(base, style || 'color', link.network) : '', customIcon: undefined }) }
  const missing = SOCIAL_NETWORKS.filter(network => !links.some(link => link.network === network.key))
  return <>
    {legacy && <div className="eds-social-upgrade">
      <p>This social block was added before icons, so it shows its links as text.</p>
      <button type="button" disabled={!structural} onClick={() => setStyle('color')}>Show as icons</button>
    </div>}
    <div className="eds-social-styles" role="radiogroup" aria-label="Icon style">
      {SOCIAL_STYLES.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={style === key} aria-label={`${label} icons`} disabled={!structural} className={`eds-social-style is-${key}`} onClick={() => setStyle(key)}>
        <span>{['facebook', 'instagram', 'x'].map(network => <img key={network} src={socialIconUrl(base, key, network)} alt="" />)}</span>
        <small>{label}</small>
      </button>)}
    </div>
    <div className="eds-social-list">{links.map((link, index) => {
      const network = SOCIAL_NETWORKS.find(item => item.key === link.network)
      const name = link.label || network?.label || 'Social profile'
      return <section className="eds-social-card" key={index} aria-label={name}>
        <div className="eds-social-head">
          <span className={`eds-social-icon${style === 'white' && !link.customIcon ? ' is-on-dark' : ''}`} aria-hidden="true">{link.icon ? <img src={link.icon} alt="" /> : <Link2 size={14} />}</span>
          <strong>{name}</strong>
          <div className="eds-social-tools">
            <button type="button" aria-label={`Move ${name} up`} title="Move up" disabled={!structural || index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
            <button type="button" aria-label={`Move ${name} down`} title="Move down" disabled={!structural || index === links.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
            <button type="button" aria-label={`Remove ${name}`} title="Remove" disabled={!structural} onClick={() => { onChange({ ...content, links: links.filter((_, i) => i !== index) }); setOpen(null) }}><Trash2 size={14} /></button>
          </div>
        </div>
        <CommitInput aria-label={`${name} link`} value={link.url} placeholder={network?.example || 'https://'} onCommit={url => setLink(index, { url })} />
        <button type="button" className="eds-social-more" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)}>{open === index ? <ChevronDown size={13} /> : <ChevronRight size={13} />}Icon and name</button>
        {open === index && <div className="eds-social-options">
          <div className="eds-social-replace">
            {tools.pickImage && <button type="button" disabled={!structural} onClick={() => tools.pickImage('library', img => replaceIcon(index, img?.src))}><ImageIcon size={13} aria-hidden="true" />Library</button>}
            {tools.uploadFile && <label className={structural ? '' : 'is-disabled'}><Upload size={13} aria-hidden="true" />Upload
              <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" disabled={!structural} onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) replaceIcon(index, (await tools.uploadFile(file))?.src)
              }} /></label>}
            {link.customIcon && link.network && <button type="button" disabled={!structural} onClick={() => resetIcon(index)}><RotateCcw size={13} aria-hidden="true" />Standard icon</button>}
          </div>
          <Input label="Icon address" hint="A square PNG, at least 96px, shows sharpest."><CommitInput aria-label={`${name} icon address`} value={link.icon} placeholder="https://…/icon.png" onCommit={icon => icon ? replaceIcon(index, icon) : resetIcon(index)} /></Input>
          <Input label="Name" hint="Read out by screen readers, and shown if images are off."><CommitInput aria-label={`${name} name`} value={link.label} maxLength={80} onCommit={label => setLink(index, { label })} /></Input>
        </div>}
      </section>
    })}</div>
    <div className="eds-social-add">
      <button type="button" className="eds-advanced-add" aria-expanded={adding} disabled={!structural || links.length >= 12} onClick={() => setAdding(value => !value)}><Plus size={14} />Add a network</button>
      {adding && <div className="eds-social-menu" role="menu">
        {missing.map(network => <button key={network.key} type="button" role="menuitem" onClick={() => add(network.key)}><img src={socialIconUrl(base, style || 'color', network.key)} alt="" />{network.label}</button>)}
        <button type="button" role="menuitem" onClick={() => add(null)}><Link2 size={16} />Another link</button>
      </div>}
    </div>
    <fieldset className="eds-social-layout" disabled={!structural}>
      <div className="eds-social-row"><span>Size</span>
        <input type="range" aria-label="Icon size" min={16} max={64} step={2} value={content.size} onChange={event => onChange({ ...content, size: Number(event.target.value) })} />
        <output>{content.size}px</output></div>
      <div className="eds-social-row"><span>Spacing</span>
        <input type="range" aria-label="Space between icons" min={0} max={40} step={2} value={content.gap} onChange={event => onChange({ ...content, gap: Number(event.target.value) })} />
        <output>{content.gap}px</output></div>
      <div className="eds-social-row"><span>Align</span>
        <div className="cc-seg" role="group" aria-label="Social alignment">
          {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([value, Icon]) => <button key={value} type="button" aria-pressed={content.align === value} aria-label={`Align ${value}`} onClick={() => onChange({ ...content, align: value })}><Icon size={14} /></button>)}
        </div></div>
    </fieldset>
  </>
}

// Images come and go, but a block's list has no reorder arrows: dragging isn't part of it either.
function CarouselSettings({ content, onChange, structural }) {
  const tools = useContext(EditorTools)
  const images = content.images || []
  const setImage = (index, patch) => onChange({ ...content, images: images.map((image, i) => i === index ? { ...image, ...patch } : image) })
  return <>
    <p className="eds-setting-hint">Moves in Apple Mail. Gmail and Outlook show the first image.</p>
    <div className="eds-advanced-list">{images.map((image, index) => <section className="eds-advanced-card" key={image.id || index} aria-label={`Image ${index + 1}`}>
      <div className="eds-advanced-card-title"><strong>Image {index + 1}</strong><div>
        <button type="button" aria-label={`Remove image ${index + 1}`} title="Remove" disabled={!structural || images.length < 2} onClick={() => onChange({ ...content, images: images.filter((_, i) => i !== index) })}><Trash2 size={14} /></button>
      </div></div>
      {image.src && <img className="eds-advanced-thumb" src={image.src} alt="" />}
      <div className="eds-social-replace">
        {tools.pickImage && <button type="button" onClick={() => tools.pickImage('library', picked => picked?.src && setImage(index, { src: picked.src, alt: image.alt || picked.alt || '' }))}><ImageIcon size={13} aria-hidden="true" />Library</button>}
        {tools.uploadFile && <label><Upload size={13} aria-hidden="true" />Upload
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={async event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            const uploaded = file && await tools.uploadFile(file)
            if (uploaded?.src) setImage(index, { src: uploaded.src, alt: image.alt || uploaded.alt || '' })
          }} /></label>}
      </div>
      <Input label="Image address"><CommitInput aria-label={`Image ${index + 1} address`} value={image.src} placeholder="https://" onCommit={src => setImage(index, { src })} /></Input>
      <Input label="Alt text"><CommitInput aria-label={`Image ${index + 1} alt text`} value={image.alt} maxLength={500} onCommit={alt => setImage(index, { alt })} /></Input>
      <Input label="Link"><CommitInput aria-label={`Image ${index + 1} link`} value={image.href} placeholder="https://" onCommit={href => setImage(index, { href })} /></Input>
    </section>)}</div>
    <button type="button" className="eds-advanced-add" disabled={!structural || images.length >= 8} onClick={() => onChange({ ...content, images: [...images, { id: globalThis.crypto.randomUUID(), src: '', alt: '', href: '' }] })}><Plus size={14} />Add image</button>
  </>
}

function AccordionSettings({ content, onChange, structural }) {
  const rows = content.rows || []
  const setRow = (index, patch) => onChange({ ...content, rows: rows.map((row, i) => i === index ? { ...row, ...patch } : row) })
  return <>
    <p className="eds-setting-hint">Opens and closes in Apple Mail. Gmail and Outlook show every row open.</p>
    <div className="eds-advanced-list">{rows.map((row, index) => <section className="eds-advanced-card" key={row.id || index} aria-label={`Row ${index + 1}`}>
      <div className="eds-advanced-card-title"><strong>Row {index + 1}</strong><div>
        <button type="button" aria-label={`Remove row ${index + 1}`} title="Remove" disabled={!structural || rows.length < 2} onClick={() => onChange({ ...content, rows: rows.filter((_, i) => i !== index) })}><Trash2 size={14} /></button>
      </div></div>
      <Input label="Title"><CommitInput aria-label={`Row ${index + 1} title`} value={row.title} maxLength={200} onCommit={title => setRow(index, { title })} /></Input>
      <Input label="Text"><CommitInput multiline rows={3} aria-label={`Row ${index + 1} text`} value={row.body} maxLength={5000} onCommit={body => setRow(index, { body })} /></Input>
    </section>)}</div>
    <button type="button" className="eds-advanced-add" disabled={!structural || rows.length >= 12} onClick={() => onChange({ ...content, rows: [...rows, { id: globalThis.crypto.randomUUID(), title: `Question ${rows.length + 1}`, body: '' }] })}><Plus size={14} />Add row</button>
  </>
}

function NavbarSettings({ content, onChange, structural, palette }) {
  const links = content.links || []
  const setLink = (index, patch) => onChange({ ...content, links: links.map((link, i) => i === index ? { ...link, ...patch } : link) })
  return <>
    <div className="eds-advanced-list">{links.map((link, index) => <section className="eds-advanced-card" key={link.id || index} aria-label={`Link ${index + 1}`}>
      <div className="eds-advanced-card-title"><strong>Link {index + 1}</strong><div>
        <button type="button" aria-label={`Remove link ${index + 1}`} title="Remove" disabled={!structural || links.length < 2} onClick={() => onChange({ ...content, links: links.filter((_, i) => i !== index) })}><Trash2 size={14} /></button>
      </div></div>
      <Input label="Label"><CommitInput aria-label={`Link ${index + 1} label`} value={link.label} maxLength={80} onCommit={label => setLink(index, { label })} /></Input>
      <Input label="Link"><CommitInput aria-label={`Link ${index + 1} address`} value={link.url} placeholder="https://" onCommit={url => setLink(index, { url })} /></Input>
    </section>)}</div>
    <button type="button" className="eds-advanced-add" disabled={!structural || links.length >= NAVBAR_MAX_LINKS} onClick={() => onChange({ ...content, links: [...links, { id: globalThis.crypto.randomUUID(), label: 'Link', url: '' }] })}><Plus size={14} />Add link</button>
    <fieldset className="eds-social-layout" disabled={!structural}>
      <div className="eds-social-row"><span>Align</span>
        <div className="cc-seg" role="group" aria-label="Navbar alignment">
          {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([value, Icon]) => <button key={value} type="button" aria-pressed={content.align === value} aria-label={`Align ${value}`} onClick={() => onChange({ ...content, align: value })}><Icon size={14} /></button>)}
        </div></div>
      <div className="eds-social-row"><span>Size</span>
        <input type="range" aria-label="Link size" min={10} max={40} value={content.size} onChange={event => onChange({ ...content, size: Number(event.target.value) })} />
        <output>{content.size}px</output></div>
      <div className="eds-social-row"><span>Spacing</span>
        <input type="range" aria-label="Space between links" min={0} max={80} step={2} value={content.gap} onChange={event => onChange({ ...content, gap: Number(event.target.value) })} />
        <output>{content.gap}px</output></div>
      <div className="eds-social-row"><span>Bold</span><input type="checkbox" role="switch" aria-label="Bold links" checked={!!content.bold} onChange={event => onChange({ ...content, bold: event.target.checked })} /></div>
      <div className="eds-social-row"><span>Underline</span><input type="checkbox" role="switch" aria-label="Underline links" checked={!!content.underline} onChange={event => onChange({ ...content, underline: event.target.checked })} /></div>
    </fieldset>
    <Input label="Color"><ColorInput label="Link color" value={content.color || ''} palette={palette} onChange={color => onChange({ ...content, color })} /></Input>
  </>
}

function TableSettings({ content, onChange, structural, palette }) {
  const rows = content.rows || [['', '']]
  const count = rows[0]?.length || 1
  const setCell = (r, c, value) => onChange({ ...content, rows: rows.map((row, ri) => ri === r ? row.map((cell, ci) => ci === c ? value : cell) : row) })
  return <>
    <p className="eds-setting-hint">Edit table cells below. Use the header row for column labels.</p>
    <div className="eds-advanced-table-scroll"><table className="eds-advanced-table"><thead><tr>
      {Array.from({ length: count }, (_, index) => <th key={index} scope="col"><span>{index + 1}</span><button type="button" aria-label={`Remove table column ${index + 1}`} disabled={!structural || count === 1} onClick={() => onChange({ ...content, rows: rows.map(row => row.filter((_, i) => i !== index)) })}><Trash2 size={12} /></button></th>)}<th />
    </tr></thead><tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}><CommitInput multiline aria-label={`Table row ${r + 1} column ${c + 1}`} value={cell} maxLength={2000} rows={2} onCommit={value => setCell(r, c, value)} /></td>)}
      <td><button type="button" aria-label={`Remove table row ${r + 1}`} disabled={!structural || rows.length === 1} onClick={() => onChange({ ...content, rows: rows.filter((_, i) => i !== r) })}><Trash2 size={13} /></button></td>
    </tr>)}</tbody></table></div>
    <div className="eds-advanced-actions">
      <button type="button" className="eds-advanced-add" disabled={!structural || rows.length >= 20} onClick={() => onChange({ ...content, rows: [...rows, Array(count).fill('')] })}><Plus size={14} />Add row</button>
      <button type="button" className="eds-advanced-add" disabled={!structural || count >= 8} onClick={() => onChange({ ...content, rows: rows.map(row => [...row, '']) })}><Plus size={14} />Add column</button>
    </div>
    <fieldset disabled={!structural}><label className="eds-layout-toggle"><span>First row is a header</span><input type="checkbox" aria-label="Table header row" checked={content.header} onChange={event => onChange({ ...content, header: event.target.checked })} /></label>
    <div className="eds-advanced-grid">
      <Input label="Border color"><ColorInput label="Table border color" value={content.borderColor} palette={palette} onChange={borderColor => onChange({ ...content, borderColor: borderColor.toLowerCase() })} /></Input>
      <Input label="Cell padding"><SpacingField label="Cell padding" value={content.cellPadding} min={0} max={40} suffix="px" required onCommit={cellPadding => onChange({ ...content, cellPadding })} /></Input>
    </div></fieldset>
  </>
}

function NestedSettings({ content, onConfigure, structural }) {
  const columns = content.columns || []
  return <>
    <p className="eds-setting-hint">Drop content into these empty columns on the canvas, or select a nested column in the Content panel.</p>
    <fieldset disabled={!structural}>
      <Input label="Columns"><div className="eds-advanced-column-presets">{[1, 2, 3, 4].map(count => {
        const containsContent = columns.slice(count).some(column => column.items?.length)
        return <button key={count} type="button" aria-label={`${count} nested ${count === 1 ? 'column' : 'columns'}`} aria-pressed={columns.length === count} disabled={containsContent}
          title={containsContent ? 'Move or remove content from the last columns first' : `${count} columns`} onClick={() => onConfigure({ columnCount: count })}>
          <span aria-hidden="true">{Array.from({ length: count }, (_, index) => <i key={index} />)}</span>{count}
        </button>
      })}</div></Input>
      <label className="eds-layout-toggle"><span>Stack columns on mobile</span><input type="checkbox" aria-label="Stack nested columns on mobile" checked={content.stackOnMobile !== false} onChange={event => onConfigure({ stackOnMobile: event.target.checked })} /></label>
    </fieldset>
    {columns.some(column => column.items?.length) && <p className="eds-setting-hint">Move content out of a column before removing it.</p>}
  </>
}

function HtmlSettings({ content, onChange, structural, disabled }) {
  const [warnings, setWarnings] = useState([])
  const commit = html => {
    const cleaned = normalizeContent('html', { ...content, html })
    setWarnings(cleaned.warnings)
    onChange(cleaned.value)
    return cleaned.value.html
  }
  return <>
    <Input label="Email HTML"><CommitInput multiline disabled={!structural || disabled} aria-label="Email HTML" value={content.html} maxLength={50000} rows={12} spellCheck={false} className="eds-advanced-code" placeholder="<table>…</table>" onCommit={commit} /></Input>
    <p className="eds-setting-hint">{structural ? 'Paste email HTML. Scripts, forms and embedded frames are not supported. Changes apply when you leave this field.' : 'HTML is set by this template. Its layout stays unchanged.'}</p>
    {warnings.length > 0 && <p role="status" className="eds-advanced-notice">{warnings.join(' ')} The cleaned HTML is shown above.</p>}
  </>
}

/** Advanced payloads still go through the same canonical field update as other blocks. */
// palette: the design system's colours (paletteSwatches), offered in the colour pickers; these colours are stored as hex.
export default function AdvancedContentSettings({ item, onChange, onConfigure, structural, disabled = false, error, palette = [], productFeeds }) {
  const { ZembulaPicker } = useContext(EditorTools).features || {}
  if (!ADVANCED_KINDS.includes(item.kind)) return null
  const content = item.content || createAdvancedContent(item.kind, undefined, { assetBase: typeof window === 'undefined' ? '' : window.location.origin })
  return <div className="eds-advanced-settings" data-content-kind={item.kind}>
    {item.kind === 'product_feed' && <ProductFeedSettings content={content} onChange={onChange} disabled={disabled} structural={structural} discovery={productFeeds} />}
    {item.kind === 'social' && <SocialSettings content={content} onChange={onChange} structural={structural} />}
    {item.kind === 'table' && <TableSettings content={content} onChange={onChange} structural={structural} palette={palette} />}
    {item.kind === 'carousel' && <CarouselSettings content={content} onChange={onChange} structural={structural} />}
    {item.kind === 'accordion' && <AccordionSettings content={content} onChange={onChange} structural={structural} />}
    {item.kind === 'navbar' && <NavbarSettings content={content} onChange={onChange} structural={structural} palette={palette} />}
    {item.kind === 'nested' && <NestedSettings content={content} onConfigure={onConfigure} structural={structural} />}
    {item.kind === 'html' && <HtmlSettings content={content} onChange={onChange} structural={structural} disabled={disabled} />}
    {item.kind === 'zembula' && <>
      {ZembulaPicker && <ZembulaPicker disabled={disabled} onSelect={selection => onChange({ ...content, ...selection })} />}
      <Input label="Dynamic image URL"><CommitInput aria-label="Zembula dynamic image URL" value={content.src} placeholder="https://" onCommit={src => onChange({ ...content, src })} /></Input>
      <Input label="Click-through URL"><CommitInput aria-label="Zembula click-through URL" value={content.href} placeholder="https://" onCommit={href => onChange({ ...content, href })} /></Input>
      <Input label="Alt text"><CommitInput aria-label="Zembula alt text" value={content.alt} maxLength={500} onCommit={alt => onChange({ ...content, alt })} /></Input>
      <Input label="Preview image URL (optional)" hint="For previews with sample data. The dynamic URL is used in exports."><CommitInput aria-label="Zembula preview image URL" value={content.previewSrc} placeholder="https://" onCommit={previewSrc => onChange({ ...content, previewSrc })} /></Input>
    </>}
    {error && <p role="alert" className="eds-layout-settings-error">{error}</p>}
  </div>
}
