import { useState } from 'react'
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js'
import { supabase } from '../supabase'
import type { ProductoTienda } from '../types/database'

type CarritoProps = {
  products: ProductoTienda[]
  loading: boolean
  cart: number[]
  onAdd: (id: number) => void
  onRemove: (id: number) => void
  onClear: () => void
  onNavigate: (page: string) => void
}

type OrderSuccess = {
  transactionId: string
  totalFormatted: string
  payerName: string
}

const currency = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
})

const paypalClientId = import.meta.env.VITE_PAYPAL_CLIENT_ID as string | undefined

export default function Carrito({
  products,
  loading,
  cart,
  onAdd,
  onRemove,
  onClear,
  onNavigate,
}: CarritoProps) {
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [processingOrder, setProcessingOrder] = useState(false)
  const [orderSuccess, setOrderSuccess] = useState<OrderSuccess | null>(null)

  const items = products
    .filter(product => cart.includes(product.id))
    .map(product => ({
      ...product,
      quantity: cart.filter(id => id === product.id).length,
    }))

  const subtotalCents = items.reduce(
    (sum, product) => sum + Math.round(product.priceNumeric * 100) * product.quantity,
    0
  )
  const subtotalAmount = subtotalCents / 100
  const totalString = subtotalAmount.toFixed(2)

  async function guardarPedidoEnSupabase(
    payerName: string,
    payerEmail: string,
    shippingAddress?: {
      address_line_1?: string
      postal_code?: string
      admin_area_2?: string
      admin_area_1?: string
      country_code?: string
    }
  ) {
    const {
      data: { session },
    } = await supabase.auth.getSession()

    const { data: pedido, error: pedidoError } = await supabase
      .from('pedidos')
      .insert({
        usuario_id: session?.user.id ?? null,
        estado: 'pagado',
        subtotal: subtotalAmount,
        envio: 0,
        total: subtotalAmount,
        moneda: 'EUR',
        nombre_destinatario: payerName,
        email_contacto: payerEmail || session?.user.email || 'cliente@deepintheflower.com',
        telefono_contacto: 'Sin especificar',
        direccion: shippingAddress?.address_line_1 || 'Recogida / Envío estándar',
        codigo_postal: shippingAddress?.postal_code || '08820',
        ciudad: shippingAddress?.admin_area_2 || 'Barcelona',
        provincia: shippingAddress?.admin_area_1 || 'Barcelona',
        pais: shippingAddress?.country_code || 'ES',
      })
      .select('id')
      .single()

    if (pedidoError || !pedido) {
      console.error('Error guardando el pedido en Supabase:', pedidoError)
      return
    }

    const detalles = items.map(item => ({
      pedido_id: pedido.id,
      producto_id: item.id,
      nombre_producto: item.name,
      cantidad: item.quantity,
      precio_unitario: item.priceNumeric,
    }))

    const { error: detallesError } = await supabase
      .from('detalles_pedido')
      .insert(detalles)

    if (detallesError) {
      console.error('Error guardando detalles_pedido:', detallesError)
    }

    const { error: pagoError } = await supabase.from('pagos').insert({
      pedido_id: pedido.id,
      proveedor: 'paypal',
      importe: subtotalAmount,
      moneda: 'EUR',
      estado: 'completado',
    })

    if (pagoError) {
      console.error('Error guardando el pago:', pagoError)
    }
  }

  return (
    <main className="min-h-screen bg-ink text-foreground">
      <section className="border-b border-border px-6 py-16 md:px-12 md:py-24 lg:px-20">
        <div className="flex flex-wrap items-end justify-between gap-8">
          <div>
            <p className="mb-6 font-mono text-xs uppercase tracking-widest text-primary">
              Tu selección / {String(cart.length).padStart(2, '0')}
            </p>
            <h1 className="font-display text-6xl leading-none md:text-8xl">
              Tu <span className="italic text-primary">cesta.</span>
            </h1>
          </div>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Un pequeño jardín de cosas que te han gustado. Revísalo antes de completar tu pedido.
          </p>
        </div>
      </section>

      {orderSuccess ? (
        <section className="flex min-h-[480px] flex-col items-center justify-center px-6 py-20 text-center">
          <span
            aria-hidden="true"
            className="font-display text-7xl italic text-primary"
          >
            ✓
          </span>
          <p className="mt-6 font-mono text-xs uppercase tracking-widest text-primary">
            Pedido confirmado
          </p>
          <h2 className="mt-3 font-display text-4xl md:text-5xl">
            Gracias por tu compra, {orderSuccess.payerName}.
          </h2>
          <p className="mt-4 max-w-md text-muted-foreground">
            Hemos registrado tu pago de{' '}
            <span className="text-foreground">{orderSuccess.totalFormatted}</span>{' '}
            correctamente.
          </p>
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            ID de transacción PayPal: {orderSuccess.transactionId}
          </p>
          <button
            onClick={() => {
              setOrderSuccess(null)
              onNavigate('shop')
            }}
            className="mt-9 bg-primary px-7 py-4 font-mono text-xs uppercase tracking-widest text-ink transition-colors hover:bg-[#d4ff40] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            Volver a la tienda ↗
          </button>
        </section>
      ) : loading ? (
        <section className="flex min-h-[480px] flex-col items-center justify-center px-6 py-20 text-center">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Recuperando tu cesta...
          </p>
        </section>
      ) : items.length === 0 ? (
        <section className="flex min-h-[480px] flex-col items-center justify-center px-6 py-20 text-center">
          <span
            aria-hidden="true"
            className="font-display text-8xl italic text-primary/40"
          >
            ✳
          </span>
          <h2 className="mt-6 font-display text-4xl md:text-5xl">
            Aquí todavía no ha brotado nada.
          </h2>
          <p className="mt-4 max-w-md text-muted-foreground">
            Tu cesta está vacía. Date una vuelta por la tienda y encuentra algo que te haga florecer.
          </p>
          <button
            onClick={() => onNavigate('shop')}
            className="mt-9 bg-primary px-7 py-4 font-mono text-xs uppercase tracking-widest text-ink transition-colors hover:bg-[#d4ff40] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            Explorar tienda ↗
          </button>
        </section>
      ) : (
        <section className="grid gap-12 px-6 py-12 md:px-12 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16 lg:px-20 lg:py-20">
          <div>
            <div className="flex items-center justify-between border-b border-border pb-5">
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                {items.length}{' '}
                {items.length === 1 ? 'producto diferente' : 'productos diferentes'}
              </p>
              <button
                onClick={onClear}
                className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline underline-offset-4 transition-colors hover:text-primary"
              >
                Vaciar cesta
              </button>
            </div>
            {items.map(product => (
              <article
                key={product.id}
                className="grid grid-cols-[100px_1fr] gap-5 border-b border-border py-7 sm:grid-cols-[140px_1fr] sm:gap-8"
              >
                <img
                  src={product.img}
                  alt={product.name}
                  className="h-32 w-full object-cover sm:h-40"
                />
                <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:gap-6">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                      {product.cat}
                    </p>
                    <h2 className="mt-2 font-display text-xl leading-tight sm:text-2xl">
                      {product.name}
                    </h2>
                    <p className="mt-3 font-mono text-sm text-primary">
                      {product.priceFormatted} / unidad
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-4 sm:flex-col sm:items-end">
                    <span className="font-display text-xl text-foreground">
                      {currency.format(
                        (Math.round(product.priceNumeric * 100) * product.quantity) / 100
                      )}
                    </span>
                    <div className="flex items-center border border-border font-mono text-sm">
                      <button
                        onClick={() => onRemove(product.id)}
                        aria-label={`Quitar una unidad de ${product.name}`}
                        className="px-3 py-2 text-primary transition-colors hover:bg-secondary"
                      >
                        −
                      </button>
                      <span
                        className="min-w-8 text-center"
                        aria-label={`${product.quantity} unidades`}
                      >
                        {product.quantity}
                      </span>
                      <button
                        onClick={() => onAdd(product.id)}
                        disabled={product.quantity >= product.stock}
                        aria-label={`Añadir una unidad de ${product.name}`}
                        className="px-3 py-2 text-primary transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
            <button
              onClick={() => onNavigate('shop')}
              className="mt-8 font-mono text-xs uppercase tracking-widest text-primary transition-colors hover:text-foreground"
            >
              ← Seguir comprando
            </button>
          </div>

          <aside className="h-fit border border-border bg-card p-6 sm:p-8">
            <p className="font-mono text-xs uppercase tracking-widest text-primary">
              Resumen de la cesta
            </p>
            <div className="mt-8 flex justify-between gap-5 border-b border-border pb-5 text-sm text-muted-foreground">
              <span>Productos ({cart.length})</span>
              <span>{currency.format(subtotalAmount)}</span>
            </div>
            <div className="mt-5 flex items-baseline justify-between gap-4">
              <span className="font-display text-2xl">Total</span>
              <span className="font-display text-3xl text-primary">
                {currency.format(subtotalAmount)}
              </span>
            </div>

            <div className="mt-8 border-t border-border pt-6">
              {paypalClientId ? (
                <PayPalScriptProvider
                  options={{
                    clientId: paypalClientId,
                    currency: 'EUR',
                    intent: 'capture',
                  }}
                >
                  <PayPalButtons
                    style={{
                      layout: 'vertical',
                      color: 'gold',
                      shape: 'rect',
                      label: 'paypal',
                    }}
                    disabled={processingOrder}
                    forceReRender={[totalString]}
                    createOrder={(_data, actions) => {
                      setPaymentError(null)
                      return actions.order.create({
                        intent: 'CAPTURE',
                        purchase_units: [
                          {
                            description: 'Pedido en Deep In The Flower',
                            amount: {
                              currency_code: 'EUR',
                              value: totalString,
                            },
                          },
                        ],
                      })
                    }}
                    onApprove={async (_data, actions) => {
                      if (!actions.order) return
                      setProcessingOrder(true)
                      try {
                        const details = await actions.order.capture()
                        const givenName = details.payer?.name?.given_name ?? ''
                        const surname = details.payer?.name?.surname ?? ''
                        const payerName = `${givenName} ${surname}`.trim() || 'Cliente'
                        const payerEmail = details.payer?.email_address ?? ''
                        const shippingAddress = details.purchase_units?.[0]?.shipping?.address

                        await guardarPedidoEnSupabase(payerName, payerEmail, shippingAddress)

                        setOrderSuccess({
                          transactionId: details.id ?? 'CONFIRMED',
                          totalFormatted: currency.format(subtotalAmount),
                          payerName,
                        })
                        onClear()
                      } catch (err) {
                        console.error(err)
                        setPaymentError('No se pudo completar el pago. Inténtalo de nuevo.')
                      } finally {
                        setProcessingOrder(false)
                      }
                    }}
                    onError={err => {
                      console.error('Error de PayPal:', err)
                      setPaymentError('Ha ocurrido un error al conectar con PayPal.')
                    }}
                  />
                </PayPalScriptProvider>
              ) : (
                <p className="font-mono text-xs text-red-400">
                  Falta configurar VITE_PAYPAL_CLIENT_ID en las variables de entorno.
                </p>
              )}

              {paymentError && (
                <p className="mt-3 text-xs text-red-400">{paymentError}</p>
              )}

              <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                Pago seguro en modo pruebas (PayPal Sandbox). No se realiza ningún cargo real.
              </p>
            </div>
          </aside>
        </section>
      )}
    </main>
  )
}