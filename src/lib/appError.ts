
/**
 * 🚀 Datalake HTTP Status Codes Reference
 * Agrupación de los códigos de estado HTTP más utilizados en la API y Workers.
 */
export const HTTP_STATUS = {
    // ============================================================================
    // 🟢 2xx: ÉXITO (La petición fue recibida, entendida y aceptada)
    // ============================================================================

    /** * El servidor procesó la petición correctamente. 
     * Ideal para respuestas de lecturas (GET) o actualizaciones (PUT/PATCH).
     */
    OK: 200,

    /** * El recurso se ha creado correctamente. 
     * Úsalo cuando insertes con éxito un nuevo medio o noticia en la base de datos final.
     */
    CREATED: 201,

    /** * La petición ha sido aceptada para procesamiento, pero aún no ha terminado. 
     * 🔥 ¡EL CÓDIGO DE ORO PARA TUS SCRAPERS! Úsalo cuando el backend reciba el lote
     * de 150 noticias, las guarde en la tabla de tránsito y libere al scraper de inmediato.
     */
    ACCEPTED: 202,

    /** * La petición se completó con éxito, pero la respuesta no devuelve ningún cuerpo de texto. 
     * Típico de peticiones DELETE.
     */
    NO_CONTENT: 204,

    // ============================================================================
    // 🟡 3xx: REDIRECCIÓN (Se necesita realizar más acciones para completar la petición)
    // ============================================================================

    /** * El recurso solicitado ha sido movido de forma permanente a una nueva URL.
     */
    MOVED_PERMANENTLY: 301,

    /** * El recurso se encuentra temporalmente en otra URL. 
     * Muy común cuando APIs externas cambian de ruta dinámicamente.
     */
    FOUND: 302,

    /** * El recurso no ha cambiado desde la última petición. 
     * Sirve para ahorro de caché en el navegador o cliente.
     */
    NOT_MODIFIED: 304,

    // ============================================================================
    // 🟠 4xx: ERRORES DEL CLIENTE (La petición contiene sintaxis incorrecta o no puede procesarse)
    // ============================================================================

    /** * El servidor no pudo entender la petición por sintaxis inválida. 
     * Úsalo si el JSON que te manda el scraper está mal formado o le faltan campos obligatorios.
     */
    BAD_REQUEST: 400,

    /** * Falta autenticación o es inválida. 
     * Lánzalo si un scraper intenta pegarle a tu backend sin el Token o API Key correcto.
     */
    UNAUTHORIZED: 401,

    /** * El cliente no tiene los permisos necesarios para este recurso (aunque esté autenticado). 
     * Típico de cuando intentas acceder a rutas de administración con un usuario básico.
     */
    FORBIDDEN: 403,

    /** * El servidor no puede encontrar el recurso solicitado. 
     * Por ejemplo, si buscas un `mediaId` que no existe en tu base de datos.
     */
    NOT_FOUND: 404,

    /** * Conflicto en el estado del recurso. 
     * Útil si intentas insertar un medio con una URL que ya existe y viola una restricción única (Unique Constraint).
     */
    CONFLICT: 409,

    /** * La petición estaba bien formada, pero contiene errores semánticos. 
     * Ideal si un campo tiene un tipo correcto (string) pero un valor inválido (ej. un formato de URL roto).
     */
    UNPROCESSABLE_ENTITY: 422,

    /** * El cliente ha enviado demasiadas peticiones en un periodo de tiempo corto. 
     * 🚨 ¡Lo que te va a escupir SimilarWeb o Wikidata si tu Worker se vuelve loco y no respeta las pausas!
     */
    TOO_MANY_REQUESTS: 429,

    // ============================================================================
    // 🔴 5xx: ERRORES DEL SERVIDOR (El servidor falló al intentar procesar una petición válida)
    // ============================================================================

    /** * Error genérico en el servidor. El clásico "se ha roto algo abajo". 
     * Lánzalo en tu catch global si ocurre un bug inesperado de código.
     */
    INTERNAL_SERVER_ERROR: 500,

    /** * El servidor, actuando como proxy, recibió una respuesta inválida del servidor de origen. 
     * Ocurre mucho si usas Nginx o Cloudflare delante de tu API y tu proceso de Bun se apaga de golpe.
     */
    BAD_GATEWAY: 502,

    /** * El servidor no está listo para manejar la petición (por mantenimiento o sobrecarga). 
     * Una respuesta temporal excelente si tu base de datos está colapsada por un Bulk Insert masivo.
     */
    SERVICE_UNAVAILABLE: 503,

    /** * El servidor tardó demasiado en responder. 
     * El error que verás si tu scraper se queda colgado esperando a que el backend procese sincrónicamente las noticias.
     */
    GATEWAY_TIMEOUT: 504,
} as const; // 'as const' hace que los valores sean de solo lectura y Typescript infiera los números exactos.

// 💡 Ejemplo de tipo extraído automáticamente para tipar tus respuestas:
type HttpStatusCode = typeof HTTP_STATUS[keyof typeof HTTP_STATUS];

// Extraemos por separado los códigos que son errores reales (4xx y 5xx)
export type ErrorHttpStatusCode =
    | 400 | 401 | 403 | 404 | 409 | 422 | 429  // 4xx
    | 500 | 502 | 503 | 504;                 // 5xx

// Class for controlling errors and select manually the status
export class AppError extends Error {
    // Añadimos propiedades personalizadas para nuestra lógica
    public readonly code: string;
    public readonly status: ErrorHttpStatusCode;
    public readonly isOperational: boolean;

    constructor(
        message: string,
        status: ErrorHttpStatusCode = HTTP_STATUS.BAD_GATEWAY as ErrorHttpStatusCode,
        code: string = "UNKNOWN",
        isOperational = true
    ) {
        // 1. Llamamos al constructor del Error nativo
        super(message);

        this.code = code;
        this.status = status;
        this.isOperational = isOperational; // true = error controlado, false = bug grave

        // 2. Asignamos el nombre de la clase al error (por defecto sería simplemente "Error")
        this.name = this.constructor.name;

        // 3. Capturamos la traza de la pila (Stack Trace) sin incluir este constructor
        Error.captureStackTrace(this, this.constructor);
    }
}