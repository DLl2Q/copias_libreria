'use client'

import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

const EXPORT_PAGE_WIDTH = 1080
const EXPORT_PAGE_HEIGHT = 1920 // relacion de aspecto 9:16
const EXPORT_SCALE = 2

const HEADER_PADDING_X = 56
const HEADER_PADDING_Y = 48
const HEADER_TITLE_FONT = 'bold 64px sans-serif'
const HEADER_DESC_FONT = '38px sans-serif'
const HEADER_TITLE_LINE_HEIGHT = 76
const HEADER_DESC_LINE_HEIGHT = 50

const downloadCanvas = (canvas: HTMLCanvasElement, filename: string) => {
  return new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve()
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      resolve()
    }, 'image/png')
  })
}

const wrapCanvasText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  maxWidth: number
): string[] => {
  ctx.font = font
  const words = text.split(' ')
  const lines: string[] = []
  let current = ''
  words.forEach((word) => {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current)
      current = word
    } else {
      current = test
    }
  })
  if (current) lines.push(current)
  return lines
}

const measureHeaderHeight = (descLineCount: number) =>
  HEADER_PADDING_Y * 2 + HEADER_TITLE_LINE_HEIGHT + descLineCount * HEADER_DESC_LINE_HEIGHT

const drawReportHeader = (
  ctx: CanvasRenderingContext2D,
  titleLine: string,
  descLines: string[],
  width: number,
  height: number,
  pageLabel?: string
) => {
  ctx.save()
  ctx.fillStyle = '#eff6ff'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'top'

  let y = HEADER_PADDING_Y
  ctx.fillStyle = '#1e3a8a'
  ctx.font = HEADER_TITLE_FONT
  ctx.fillText(titleLine, HEADER_PADDING_X, y)

  if (pageLabel) {
    ctx.fillStyle = '#1f2937'
    ctx.font = '28px sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(pageLabel, width - HEADER_PADDING_X, y + 16)
    ctx.textAlign = 'left'
  }

  y += HEADER_TITLE_LINE_HEIGHT

  ctx.fillStyle = '#1f2937'
  ctx.font = HEADER_DESC_FONT
  descLines.forEach((line) => {
    ctx.fillText(line, HEADER_PADDING_X, y)
    y += HEADER_DESC_LINE_HEIGHT
  })

  ctx.strokeStyle = '#93c5fd'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(0, height - 2)
  ctx.lineTo(width, height - 2)
  ctx.stroke()
  ctx.restore()
}

const drawContinuationHeader = (
  ctx: CanvasRenderingContext2D,
  titleLine: string,
  pageLabel: string,
  width: number,
  height: number
) => {
  ctx.save()
  ctx.fillStyle = '#eff6ff'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#1e3a8a'
  ctx.font = 'bold 36px sans-serif'
  ctx.fillText(titleLine, HEADER_PADDING_X, height / 2)

  if (pageLabel) {
    ctx.fillStyle = '#1f2937'
    ctx.font = '28px sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(pageLabel, width - HEADER_PADDING_X, height / 2)
    ctx.textAlign = 'left'
  }

  ctx.strokeStyle = '#93c5fd'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(0, height - 2)
  ctx.lineTo(width, height - 2)
  ctx.stroke()
  ctx.restore()
}

const TABLE_PADDING_X = HEADER_PADDING_X
const TABLE_HEADER_HEIGHT = 60
const TABLE_ROW_HEIGHT = 58
const PERIOD_TITLE_HEIGHT = 66
const PERIOD_TOTAL_HEIGHT = 58
const SECTION_GAP = 26
const BOTTOM_MARGIN = 44
const TABLE_FONT = '26px sans-serif'
const TABLE_HEADER_FONT = 'bold 26px sans-serif'
const PERIOD_TITLE_FONT = 'bold 32px sans-serif'

interface ColumnSpec {
  label: string
  align: 'left' | 'right'
  x: number
  width: number
}

const buildColumns = (
  ratios: number[],
  labels: string[],
  aligns: Array<'left' | 'right'>,
  contentWidth: number
): ColumnSpec[] => {
  let x = TABLE_PADDING_X
  return ratios.map((ratio, idx) => {
    const width = ratio * contentWidth
    const col: ColumnSpec = { label: labels[idx], align: aligns[idx], x, width }
    x += width
    return col
  })
}

const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  if (ctx.measureText(text).width <= maxWidth) return text
  let truncated = text
  while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1)
  }
  return `${truncated}…`
}

const drawTableHeaderRow = (ctx: CanvasRenderingContext2D, columns: ColumnSpec[], y: number) => {
  ctx.save()
  ctx.fillStyle = '#3b82f6'
  ctx.fillRect(TABLE_PADDING_X, y, columns[columns.length - 1].x + columns[columns.length - 1].width - TABLE_PADDING_X, TABLE_HEADER_HEIGHT)
  ctx.fillStyle = '#ffffff'
  ctx.font = TABLE_HEADER_FONT
  ctx.textBaseline = 'middle'
  const cellY = y + TABLE_HEADER_HEIGHT / 2
  columns.forEach((col) => {
    const padding = 14
    const text = fitText(ctx, col.label, col.width - padding * 2)
    ctx.textAlign = col.align
    const textX = col.align === 'left' ? col.x + padding : col.x + col.width - padding
    ctx.fillText(text, textX, cellY)
  })
  ctx.textAlign = 'left'
  ctx.restore()
}

const drawTableDataRow = (
  ctx: CanvasRenderingContext2D,
  columns: ColumnSpec[],
  cells: string[],
  y: number,
  zebra: boolean
) => {
  ctx.save()
  const rowWidth = columns[columns.length - 1].x + columns[columns.length - 1].width - TABLE_PADDING_X
  ctx.fillStyle = zebra ? '#f3f4f6' : '#ffffff'
  ctx.fillRect(TABLE_PADDING_X, y, rowWidth, TABLE_ROW_HEIGHT)
  ctx.fillStyle = '#1f2937'
  ctx.font = TABLE_FONT
  ctx.textBaseline = 'middle'
  const cellY = y + TABLE_ROW_HEIGHT / 2
  columns.forEach((col, idx) => {
    const padding = 14
    const text = fitText(ctx, cells[idx] ?? '', col.width - padding * 2)
    ctx.textAlign = col.align
    const textX = col.align === 'left' ? col.x + padding : col.x + col.width - padding
    ctx.fillText(text, textX, cellY)
  })
  ctx.textAlign = 'left'
  ctx.strokeStyle = '#d1d5db'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(TABLE_PADDING_X, y + TABLE_ROW_HEIGHT)
  ctx.lineTo(TABLE_PADDING_X + rowWidth, y + TABLE_ROW_HEIGHT)
  ctx.stroke()
  ctx.restore()
}

const drawPeriodTitle = (ctx: CanvasRenderingContext2D, text: string, y: number, width: number) => {
  ctx.save()
  ctx.fillStyle = '#dbeafe'
  ctx.fillRect(TABLE_PADDING_X, y, width - 2 * TABLE_PADDING_X, PERIOD_TITLE_HEIGHT)
  ctx.fillStyle = '#1e3a8a'
  ctx.font = PERIOD_TITLE_FONT
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(
    fitText(ctx, text, width - 2 * TABLE_PADDING_X - 28),
    TABLE_PADDING_X + 14,
    y + PERIOD_TITLE_HEIGHT / 2
  )
  ctx.restore()
}

const drawPeriodTotal = (ctx: CanvasRenderingContext2D, text: string, y: number, width: number) => {
  ctx.save()
  ctx.fillStyle = '#e5e7eb'
  ctx.fillRect(TABLE_PADDING_X, y, width - 2 * TABLE_PADDING_X, PERIOD_TOTAL_HEIGHT)
  ctx.fillStyle = '#111827'
  ctx.font = 'bold 28px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillText(text, width - TABLE_PADDING_X - 14, y + PERIOD_TOTAL_HEIGHT / 2)
  ctx.textAlign = 'left'
  ctx.restore()
}

const drawFinalTotal = (ctx: CanvasRenderingContext2D, text: string, y: number, width: number) => {
  ctx.save()
  ctx.fillStyle = '#bfdbfe'
  ctx.fillRect(TABLE_PADDING_X, y, width - 2 * TABLE_PADDING_X, PERIOD_TOTAL_HEIGHT + 6)
  ctx.fillStyle = '#1e3a8a'
  ctx.font = 'bold 32px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillText(text, width - TABLE_PADDING_X - 14, y + (PERIOD_TOTAL_HEIGHT + 6) / 2)
  ctx.textAlign = 'left'
  ctx.restore()
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface Copy {
  id: string
  teacher_id: string
  copy_type_id: string
  date: string
  quantity: number
  paid: boolean
  paid_date?: string
  teachers: { name: string }
  copy_types: { name: string; price: number }
}

interface Teacher {
  id: string
  name: string
}

const parseDateValue = (dateValue: string) => {
  if (!dateValue) return new Date(NaN)

  const normalized = String(dateValue).trim()
  const dateOnlyMatch = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/)
  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch
    return new Date(Number(year), Number(month) - 1, Number(day))
  }

  const parsed = new Date(normalized)
  return parsed
}

const getYearMonthKey = (dateValue: string) => {
  if (!dateValue) return ''

  const parsed = parseDateValue(dateValue)
  if (Number.isNaN(parsed.getTime())) return ''

  const year = parsed.getFullYear()
  const month = parsed.getMonth() + 1
  return `${year}-${String(month).padStart(2, '0')}`
}

export default function ReportsSection() {
  const [copies, setCopies] = useState<Copy[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [selectedTeacherId, setSelectedTeacherId] = useState('')
  const [editMode, setEditMode] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selectedMonth, setSelectedMonth] = useState('') // Filtro de mes para reporte diario
  const [exporting, setExporting] = useState(false)

  const refreshData = async () => {
    setLoading(true)
    try {
      await Promise.all([fetchTeachers(), fetchCopies()])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshData()

    const handleFocus = () => {
      refreshData()
    }

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        refreshData()
      }
    }

    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  useEffect(() => {
    if (reportType !== 'daily') {
      setSelectedMonth('')
      return
    }
  }, [reportType])

  const fetchTeachers = async () => {
    const { data, error } = await supabase.from('teachers').select('*').order('name')
    if (error) console.error(error)
    else setTeachers(data || [])
  }

  const fetchCopies = async () => {
    const pageSize = 1000
    let from = 0
    const allRows: Copy[] = []

    while (true) {
      const { data, error } = await supabase
        .from('copies')
        .select(`
          *,
          teachers (name),
          copy_types (name, price)
        `)
        .order('date', { ascending: true })
        .range(from, from + pageSize - 1)

      if (error) {
        console.error('Reports fetch error', error)
        return
      }

      const rows = (data || []) as Copy[]
      if (rows.length === 0) break

      allRows.push(...rows)

      if (rows.length < pageSize) break
      from += pageSize
    }

    setCopies(allRows)
  }

  const markAsPaid = async (copyIds: string[], scope: 'individual' | 'weekly' | 'monthly') => {
    setLoading(true)
    try {
      const { error } = await supabase
        .from('copies')
        .update({ 
          paid: true, 
          paid_date: new Date().toISOString() 
        })
        .in('id', copyIds)
      
      if (error) {
        console.error(error)
        alert('Error al marcar como pagado')
      } else {
        await fetchCopies()
        alert(`${scope === 'individual' ? 'Producto' : scope === 'weekly' ? 'Semana' : 'Mes'} marcado como pagado`)
      }
    } catch (err) {
      console.error(err)
      alert('Error al procesar el pago')
    } finally {
      setLoading(false)
    }
  }

  const markIndividualAsPaid = async (copyId: string) => {
    await markAsPaid([copyId], 'individual')
  }

  const markWeekAsPaid = async (weekKey: string) => {
    const weekCopies = filteredCopies.filter(copy => getKey(copy) === weekKey && !copy.paid)
    const copyIds = weekCopies.map(copy => copy.id)
    if (copyIds.length > 0) {
      await markAsPaid(copyIds, 'weekly')
    } else {
      alert('No hay productos pendientes de pago en esta semana')
    }
  }

  const markMonthAsPaid = async (monthKey: string) => {
    const monthCopies = filteredCopies.filter(copy => getKey(copy) === monthKey && !copy.paid)
    const copyIds = monthCopies.map(copy => copy.id)
    if (copyIds.length > 0) {
      await markAsPaid(copyIds, 'monthly')
    } else {
      alert('No hay productos pendientes de pago en este mes')
    }
  }

  const groupBy = (data: Copy[], key: (item: Copy) => string) => {
    const grouped: { [key: string]: Copy[] } = {}
    data.forEach(item => {
      const k = key(item)
      if (!grouped[k]) grouped[k] = []
      grouped[k].push(item)
    })
    return grouped
  }

  const getWeekRange = (items: Copy[]) => {
    if (items.length === 0) return ''
    
    const dates = items.map(item => parseDateValue(item.date)).sort((a, b) => a.getTime() - b.getTime())
    const firstDate = dates[0]
    const lastDate = dates[dates.length - 1]
    
    const formatDate = (date: Date) => {
      return date.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
    }
    return `${formatDate(firstDate)} - ${formatDate(lastDate)}`
  }

  const getKey = (copy: Copy) => {
    const d = parseDateValue(copy.date)

    if (!Number.isNaN(d.getTime())) {
      if (reportType === 'daily') return copy.date
      if (reportType === 'weekly') {
        const year = d.getFullYear()
        const firstDayOfYear = new Date(year, 0, 1)
        const daysSinceFirstDay = Math.floor((d.getTime() - firstDayOfYear.getTime()) / (24 * 60 * 60 * 1000))
        const week = Math.ceil((daysSinceFirstDay + firstDayOfYear.getDay() + 1) / 7)
        return `${year}-W${week}`
      }
      if (reportType === 'monthly') {
        const year = d.getFullYear()
        const month = d.getMonth() + 1
        return `${year}-M${String(month).padStart(2, '0')}`
      }
    }

    return copy.date
  }

  const formatPeriod = (key: string, items?: Copy[]) => {
    if (reportType === 'daily') {
      return parseDateValue(key).toLocaleDateString('es-PE')
    }
    if (reportType === 'weekly') {
      const [year, week] = key.split('-W')
      const range = items ? getWeekRange(items) : ''
      return `Semana ${parseInt(week)} - ${range}`
    }
    if (reportType === 'monthly') {
      const [year, month] = key.split('-M')
      const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
      return `${months[parseInt(month) - 1]} ${year}`
    }
  }

  const calculateTotal = (items: Copy[]) => {
    return items.reduce((sum, item) => sum + item.quantity * item.copy_types.price, 0)
  }

  const formatDate = (date: string) => {
    return parseDateValue(date).toLocaleDateString('es-PE')
  }

  const baseCopies = copies
  const filteredCopies = selectedTeacherId 
    ? baseCopies.filter(copy => copy.teacher_id === selectedTeacherId)
    : baseCopies

  const dailyFilteredCopies = reportType === 'daily' && selectedMonth
    ? filteredCopies.filter(copy => getYearMonthKey(copy.date) === selectedMonth)
    : filteredCopies

  const displayCopies = editMode
    ? dailyFilteredCopies
    : dailyFilteredCopies.filter(copy => !copy.paid)
  const grouped = groupBy(displayCopies, getKey)

  const buildReportDescription = () => {
    const reportTypeLabel = reportType === 'daily' ? 'Diario' : reportType === 'weekly' ? 'Semanal' : 'Mensual'
    const teacherLabel = selectedTeacherId
      ? teachers.find(t => t.id === selectedTeacherId)?.name || 'Profesor seleccionado'
      : 'Todos los profesores'
    const parts = [`Reporte ${reportTypeLabel}`, `Profesor: ${teacherLabel}`]
    if (reportType === 'daily' && selectedMonth) {
      const [year, monthNum] = selectedMonth.split('-')
      const date = new Date(Number(year), Number(monthNum) - 1, 1)
      const monthName = date.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
      parts.push(`Mes: ${monthName.charAt(0).toUpperCase() + monthName.slice(1)}`)
    }
    parts.push(`Generado: ${new Date().toLocaleDateString('es-PE')}`)
    return parts.join(' · ')
  }

  const exportReportAsImages = async () => {
    setExporting(true)
    try {
      const sortedEntries = Object.entries(grouped).sort((a, b) => a[0].localeCompare(b[0]))

      if (sortedEntries.length === 0) {
        alert('No hay registros para exportar')
        return
      }

      const title = 'Reportes'
      const descriptionText = buildReportDescription()
      const contentWidth = EXPORT_PAGE_WIDTH - 2 * TABLE_PADDING_X

      const measureCtx = document.createElement('canvas').getContext('2d')!
      const descLines = wrapCanvasText(measureCtx, descriptionText, HEADER_DESC_FONT, contentWidth)

      const firstHeaderHeight = measureHeaderHeight(descLines.length)
      const CONT_HEADER_HEIGHT = 84

      const dailyColumns = buildColumns(
        [0.16, 0.26, 0.28, 0.1, 0.1, 0.1],
        ['Fecha', 'Profesor', 'Tipo', 'Cant.', 'P.Unit.', 'Subtotal'],
        ['left', 'left', 'left', 'right', 'right', 'right'],
        contentWidth
      )
      const summaryColumns = buildColumns(
        [0.3, 0.3, 0.15, 0.1, 0.15],
        ['Profesor', 'Detalle', 'Cant.', '-', 'Subtotal'],
        ['left', 'left', 'right', 'right', 'right'],
        contentWidth
      )

      type Block =
        | { kind: 'periodTitle'; text: string; height: number }
        | { kind: 'row'; cells: string[]; columns: ColumnSpec[]; isHeader: boolean; zebra: boolean; height: number }
        | { kind: 'periodTotal'; text: string; height: number }

      const blocks: Block[] = []

      sortedEntries.forEach(([period, items]) => {
        blocks.push({ kind: 'periodTitle', text: formatPeriod(period, items) || period, height: PERIOD_TITLE_HEIGHT })

        if (reportType === 'daily') {
          blocks.push({ kind: 'row', cells: dailyColumns.map(c => c.label), columns: dailyColumns, isHeader: true, zebra: false, height: TABLE_HEADER_HEIGHT })
          items.forEach((copy, idx) => {
            blocks.push({
              kind: 'row',
              columns: dailyColumns,
              isHeader: false,
              zebra: idx % 2 === 1,
              height: TABLE_ROW_HEIGHT,
              cells: [
                formatDate(copy.date),
                copy.teachers.name,
                copy.copy_types.name,
                String(copy.quantity),
                `S/ ${copy.copy_types.price.toFixed(2)}`,
                `S/ ${(copy.quantity * copy.copy_types.price).toFixed(2)}`
              ]
            })
          })
        } else {
          const itemsByTeacher = items.reduce((acc: { [key: string]: Copy[] }, item) => {
            const key = item.teacher_id
            if (!acc[key]) acc[key] = []
            acc[key].push(item)
            return acc
          }, {})
          blocks.push({ kind: 'row', cells: summaryColumns.map(c => c.label), columns: summaryColumns, isHeader: true, zebra: false, height: TABLE_HEADER_HEIGHT })
          Object.values(itemsByTeacher).forEach((teacherCopies, idx) => {
            const totalCopies = teacherCopies.reduce((sum, c) => sum + c.quantity, 0)
            const totalCost = teacherCopies.reduce((sum, c) => sum + c.quantity * c.copy_types.price, 0)
            blocks.push({
              kind: 'row',
              columns: summaryColumns,
              isHeader: false,
              zebra: idx % 2 === 1,
              height: TABLE_ROW_HEIGHT,
              cells: [
                teacherCopies[0].teachers.name,
                'Resumen',
                String(totalCopies),
                '-',
                `S/ ${totalCost.toFixed(2)}`
              ]
            })
          })
        }

        blocks.push({ kind: 'periodTotal', text: `Total: S/ ${(Math.round(calculateTotal(items) * 100) / 100).toFixed(2)}`, height: PERIOD_TOTAL_HEIGHT })
      })

      const finalTotalText = `Total General: S/ ${(Math.round(calculateTotal(displayCopies) * 100) / 100).toFixed(2)}`

      const pages: Block[][] = []
      let currentPage: Block[] = []
      let currentY = firstHeaderHeight

      blocks.forEach((block) => {
        const headerHeight = pages.length === 0 ? firstHeaderHeight : CONT_HEADER_HEIGHT
        const availableHeight = EXPORT_PAGE_HEIGHT - headerHeight - BOTTOM_MARGIN
        if (currentY + block.height > availableHeight && currentPage.length > 0) {
          pages.push(currentPage)
          currentPage = []
          currentY = CONT_HEADER_HEIGHT
        }
        currentPage.push(block)
        currentY += block.height
      })
      if (currentPage.length > 0) pages.push(currentPage)

      const lastPageY = currentY
      const fitsFinalTotal = lastPageY + SECTION_GAP + PERIOD_TOTAL_HEIGHT + 6 + BOTTOM_MARGIN <= EXPORT_PAGE_HEIGHT
      if (!fitsFinalTotal) {
        pages.push([])
      }

      const totalPages = pages.length

      for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
        const canvas = document.createElement('canvas')
        canvas.width = EXPORT_PAGE_WIDTH * EXPORT_SCALE
        canvas.height = EXPORT_PAGE_HEIGHT * EXPORT_SCALE
        const ctx = canvas.getContext('2d')!
        ctx.scale(EXPORT_SCALE, EXPORT_SCALE)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, EXPORT_PAGE_WIDTH, EXPORT_PAGE_HEIGHT)

        const isFirst = pageIndex === 0
        const pageLabel = totalPages > 1 ? `Pagina ${pageIndex + 1} de ${totalPages}` : undefined
        let y: number

        if (isFirst) {
          drawReportHeader(ctx, title, descLines, EXPORT_PAGE_WIDTH, firstHeaderHeight, pageLabel)
          y = firstHeaderHeight
        } else {
          drawContinuationHeader(ctx, title, pageLabel || '', EXPORT_PAGE_WIDTH, CONT_HEADER_HEIGHT)
          y = CONT_HEADER_HEIGHT
        }

        pages[pageIndex].forEach((block) => {
          if (block.kind === 'periodTitle') {
            drawPeriodTitle(ctx, block.text, y, EXPORT_PAGE_WIDTH)
          } else if (block.kind === 'row') {
            if (block.isHeader) {
              drawTableHeaderRow(ctx, block.columns, y)
            } else {
              drawTableDataRow(ctx, block.columns, block.cells, y, block.zebra)
            }
          } else if (block.kind === 'periodTotal') {
            drawPeriodTotal(ctx, block.text, y, EXPORT_PAGE_WIDTH)
          }
          y += block.height
        })

        if (pageIndex === totalPages - 1) {
          drawFinalTotal(ctx, finalTotalText, y + SECTION_GAP, EXPORT_PAGE_WIDTH)
        }

        const filename = `reporte-${reportType}-${pageIndex + 1}de${totalPages}.png`
        await downloadCanvas(canvas, filename)
        if (pageIndex < totalPages - 1) {
          await wait(120)
        }
      }
    } catch (err) {
      console.error('Error exporting report', err)
      alert('Error al exportar el reporte')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Reportes</h1>
      <div className="mb-4 flex gap-4 flex-wrap">
        <div>
          <label className="mr-2 font-semibold">Tipo de Reporte:</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as any)}
            className="border p-2 rounded"
          >
            <option value="daily">Diario</option>
            <option value="weekly">Semanal</option>
            <option value="monthly">Mensual</option>
          </select>
        </div>
        <div>
          <label className="mr-2 font-semibold">Profesor:</label>
          <select
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="border p-2 rounded"
          >
            <option value="">Todos los profesores</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>{teacher.name}</option>
            ))}
          </select>
        </div>
        {reportType === 'daily' && (
          <div>
            <label className="mr-2 font-semibold">Filtrar por Mes:</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="border p-2 rounded"
            >
              <option value="">Todos los meses</option>
              {(() => {
                const months = new Set<string>()
                const allRows = copies || []
                allRows.forEach(copy => {
                  const month = getYearMonthKey(copy.date)
                  if (month) months.add(month)
                })
                return Array.from(months).sort((a, b) => a.localeCompare(b)).map(month => {
                  const [year, monthNum] = month.split('-')
                  const date = new Date(Number(year), Number(monthNum) - 1, 1)
                  const monthName = date.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
                  return (
                    <option key={month} value={month}>
                      {monthName.charAt(0).toUpperCase() + monthName.slice(1)}
                    </option>
                  )
                })
              })()}
            </select>
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={() => refreshData()}
            className="px-4 py-2 rounded font-semibold transition bg-blue-600 hover:bg-blue-700 text-white"
            disabled={loading}
          >
            {loading ? 'Actualizando...' : 'Actualizar datos'}
          </button>
          <button
            onClick={() => setEditMode(!editMode)}
            className={`px-4 py-2 rounded font-semibold transition ${
              editMode 
                ? 'bg-red-500 hover:bg-red-600 text-white' 
                : 'bg-green-500 hover:bg-green-600 text-white'
            }`}
            disabled={loading}
          >
            {editMode ? 'Salir de Edición' : 'Modo Edición'}
          </button>
          <button
            onClick={() => exportReportAsImages()}
            className="px-4 py-2 rounded font-semibold transition bg-purple-600 hover:bg-purple-700 text-white"
            disabled={loading || exporting}
          >
            {exporting ? 'Exportando...' : 'Exportar como imagen'}
          </button>
        </div>
      </div>
      {Object.keys(grouped).length === 0 ? (
        <p className="text-gray-500">No hay registros</p>
      ) : (
        Object.entries(grouped)
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([period, items]) => {
            const itemsByTeacher = reportType !== 'daily' 
              ? items.reduce((acc: { [key: string]: Copy[] }, item) => {
                  const key = item.teacher_id
                  if (!acc[key]) acc[key] = []
                  acc[key].push(item)
                  return acc
                }, {})
              : null

            return (
              <div key={period} className="mb-6">
                <h2 className="text-xl font-bold mb-2 bg-blue-100 p-2 rounded">{formatPeriod(period, items)}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-gray-300 mb-2">
                    <thead className="bg-blue-500 text-white">
                      <tr>
                        {reportType === 'daily' && <th className="border p-2 text-left">Fecha</th>}
                        <th className="border p-2 text-left">Profesor</th>
                        <th className="border p-2 text-left">Tipo de Copia</th>
                        <th className="border p-2 text-right">Cantidad</th>
                        <th className="border p-2 text-right">Precio Unit.</th>
                        <th className="border p-2 text-right">Subtotal</th>
                        {editMode && <th className="border p-2 text-left">Acciones</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {reportType === 'daily' ? (
                        items.map((copy) => (
                          <tr key={copy.id} className="hover:bg-gray-100">
                            <td className="border p-2">{formatDate(copy.date)}</td>
                            <td className="border p-2">{copy.teachers.name}</td>
                            <td className="border p-2">{copy.copy_types.name}</td>
                            <td className="border p-2 text-right">{copy.quantity}</td>
                            <td className="border p-2 text-right">S/ {copy.copy_types.price.toFixed(2)}</td>
                            <td className="border p-2 text-right font-semibold">S/ {(copy.quantity * copy.copy_types.price).toFixed(2)}</td>
                            {editMode && (
                              <td className="border p-2">
                                {!copy.paid ? (
                                  <button
                                    onClick={() => markIndividualAsPaid(copy.id)}
                                    className="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600 text-sm"
                                    disabled={loading}
                                  >
                                    Marcar Pagado
                                  </button>
                                ) : (
                                  <span className="text-green-600 font-semibold text-sm">Pagado</span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))
                      ) : (
                        Object.entries(itemsByTeacher!).map(([teacherId, teacherCopies]) => {
                          const totalCopies = teacherCopies.reduce((sum, c) => sum + c.quantity, 0)
                          const totalCost = teacherCopies.reduce((sum, c) => sum + c.quantity * c.copy_types.price, 0)
                          return (
                            <tr key={teacherId} className="hover:bg-gray-100">
                              <td className="border p-2 font-semibold">{teacherCopies[0].teachers.name}</td>
                              <td className="border p-2">Resumen</td>
                              <td className="border p-2 text-right font-semibold">{totalCopies}</td>
                              <td className="border p-2 text-right">-</td>
                              <td className="border p-2 text-right font-semibold">S/ {totalCost.toFixed(2)}</td>
                              {editMode && (
                                <td className="border p-2">
                                  <button
                                    onClick={() => reportType === 'weekly' ? markWeekAsPaid(period) : markMonthAsPaid(period)}
                                    className="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm"
                                    disabled={loading}
                                  >
                                    Marcar {reportType === 'weekly' ? 'Semana' : 'Mes'} Pagado
                                  </button>
                                </td>
                              )}
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="bg-gray-200 p-2 rounded text-right font-bold">
                  Total: S/ {Math.round(calculateTotal(items) * 100) / 100}
                </div>
              </div>
            )
          })
      )}
      <div className="bg-blue-200 p-3 rounded text-right font-bold text-lg mt-6">
        Total General: S/ {Math.round(calculateTotal(displayCopies) * 100) / 100}
      </div>
    </div>
  )
}
