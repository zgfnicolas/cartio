# Otras jurisdicciones y casos que hoy no aplican

Leé esta referencia solo si cambia el contexto de Cartio: usuarios fuera de Argentina, analítica o publicidad, cobros o apps en las tiendas. Todo es punto de partida ⚖️.

## Matriz por jurisdicción
| Jurisdicción | Privacidad y cookies | Consumo y marketing | IA | Contenido de usuarios |
|---|---|---|---|---|
| UE/EEE | GDPR + ePrivacy: opt-in para cookies no esenciales, rechazar tan fácil como aceptar, derechos en 1 mes, brecha a la autoridad en 72 h, transferencias con cláusulas tipo | Desistimiento de 14 días; European Accessibility Act para comercio electrónico | AI Act art. 50: avisar que es IA (salvo que sea evidente) y marcar el contenido sintético | DSA: notice-and-action, motivos al afectado, punto de contacto |
| Reino Unido | UK GDPR + PECR | CMA/DMCC: reseñas falsas, precios | Guía del ICO | Online Safety Act según el servicio |
| EE.UU. | Leyes estatales (CA, CO, CT, TX, OR…): opt-out de venta y publicidad dirigida, Global Privacy Control; COPPA con menores de 13 | FTC: claims con respaldo, endorsements con disclosure, regla contra reseñas falsas, CAN-SPAM, renovación automática | Sin regla general; el engaño sí está prohibido | DMCA §512: agente registrado, takedown, contra-notificación, reincidentes |
| Brasil | LGPD: base legal por finalidad, encargado | CDC: desistimiento de 7 días | En trámite | Marco Civil, art. 19 |

## Si se agrega analítica o publicidad
- Cada herramienta va primero a `vendors.yaml`, con su categoría de consentimiento (necesario, preferencias, analítica, publicidad).
- **Banner:** aceptar y rechazar con el mismo tamaño y prominencia, sin casillas premarcadas, granular por categoría y con un link permanente a "Preferencias de privacidad" en el pie.
- **Nada se carga antes de decidir** donde hace falta el opt-in, ni después de un rechazo. Se verifica con un test E2E que mira los requests a los dominios de trackers antes y después de rechazar.
- **Google Consent Mode v2:** defaults en `denied` antes de cualquier tag. El tagging del lado del servidor no elimina la necesidad de consentimiento.
- **Respetar Global Privacy Control** (`navigator.globalPrivacyControl`, header `Sec-GPC`) donde la ley lo exige.
- **Eventos tipados y sin PII:** nombres en snake_case y en pasado (`redemption_delivered`), sin emails, teléfonos ni tokens. Un chequeo en desarrollo que falle si aparecen.
- **Conversiones = resultados reales** (sello sumado, canje entregado), no clics.
- **Registro del consentimiento** con un identificador seudónimo, la versión, la región y la fuente; sin email ni IP completa.

## Si se cobra
- Precio total visible antes de pagar.
- Renovación automática explícita.
- Cancelar tan simple como contratar.
- En Argentina: botón de arrepentimiento y botón de baja (Ley 24.240 y sus resoluciones) ⚖️.

## Si se publica en App Store o Google Play
Privacy Nutrition Labels y Data Safety describen la app con sus SDKs. Antes de cada versión: diff de dependencias → diff del inventario → actualización de los formularios. En iOS, privacy manifest (`PrivacyInfo.xcprivacy`) y ATT si hay tracking entre apps.
