package expo.modules.avatarenvivo

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/*
 * Lectura de los fixtures JSON compartidos con las pruebas de Node (modules/avatar-en-vivo/__tests__/fixtures/).
 * Gradle ejecuta las pruebas de unidad con el directorio de trabajo en el módulo (android/), por eso la ruta es relativa.
 * Los números se convierten SIEMPRE a Double (como el Map que entrega Expo), no a Int.
 */
internal object Fixtures {
  private const val DIRECTORIO = "../__tests__/fixtures/"

  fun leer(nombre: String): JSONObject = JSONObject(File(DIRECTORIO + nombre).readText(Charsets.UTF_8))

  /** JSONObject → Map<String, Any?>, con los números como Double, las listas como List y null como null. */
  fun aMapa(o: JSONObject): Map<String, Any?> = o.keys().asSequence().associateWith { aValor(o.get(it)) }

  private fun aValor(v: Any?): Any? = when (v) {
    JSONObject.NULL -> null
    is JSONObject -> aMapa(v)
    is JSONArray -> (0 until v.length()).map { aValor(v.get(it)) }
    is Number -> v.toDouble()
    else -> v
  }

  fun floats(a: JSONArray): FloatArray = FloatArray(a.length()) { a.getDouble(it).toFloat() }
}
