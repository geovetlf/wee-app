import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useT, useIdioma } from '../../contexts/IdiomaContext';
import { useDireccion } from '../../hooks/useDireccion';
import { BotonPrincipal, BotonSecundario, Aviso } from './PiezasDeCrear';
import { PORTADA_WEEAI as P, textoPortada, ESPACIO_WEEAI as SP } from '../../constants/estiloWeeAi';
import { witeService } from '../../services/witeService';

/**
 * Quién verifica. Va por interpolación porque es un nombre propio (no se traduce) y la persona tiene derecho a saber a
 * quién le confía su cara (reglas de uso de BytePlus: el procesador se nombra). Los modelos son visibles en Weë desde
 * la decisión del dueño del 2026-11-15.
 */
export const PROVEEDOR_DE_VERIFICACION = 'BytePlus';

/**
 * «VERIFICA TU CARA» (WITE con BytePlus empresarial, 2026-11-26).
 *
 * Para transformar el vídeo de una persona, BytePlus tiene que haberla verificado UNA vez: una prueba de vida corta en
 * la página de BytePlus. Aquí la persona lee para qué es, da su consentimiento expreso (casilla vacía por defecto) y
 * abre la página. Cuando BytePlus devuelve el resultado, el servidor lo confirma y esta tarjeta se entera sola
 * (`witeService.seguirVerificacion`). No cobra Credits.
 */
export const VerificarCaraBytePlus: React.FC<{ cuentaUid: string; onVerificada: () => void }> = ({ cuentaUid, onVerificada }) => {
  const t = useT();
  const { locale } = useIdioma();
  const dir = useDireccion();
  const [acepto, setAcepto] = useState(false);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => witeService.seguirVerificacion(cuentaUid, (verificada, estado) => {
    if (verificada) onVerificada();
    else if (estado === 'fallida') { setEnlace(null); setAviso('weels.witeVerifyFailed'); }
  }), [cuentaUid, onVerificada]);

  const empezar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await witeService.iniciarVerificacion(String(locale));
      if (r.status === 'OK' && typeof r.h5Link === 'string') {
        setEnlace(r.h5Link);
        await Linking.openURL(r.h5Link).catch(() => undefined);
      } else {
        setAviso(r.reason === 'not_available' ? 'weels.witeErrNotAvailable' : 'weels.witeErrGeneric');
      }
    } catch {
      setAviso('weels.witeErrGeneric');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <View style={styles.tarjeta}>
      <View style={[styles.cabecera, dir.contenedor]}>
        <Ionicons name="shield-checkmark-outline" size={22} color={P.tinta} />
        <Text style={[styles.titulo, textoPortada(16, '600'), dir.texto]}>{t('weels.witeVerifyTitle')}</Text>
      </View>
      <Text style={[styles.texto, textoPortada(14, '400'), dir.texto]}>{t('weels.witeVerifyIntro', { proveedor: PROVEEDOR_DE_VERIFICACION })}</Text>
      {enlace ? (
        <>
          <Aviso texto={t('weels.witeVerifyWaiting')} />
          <BotonSecundario texto={t('weels.witeVerifyOpenAgain')} icono="enlace" onPress={() => { Linking.openURL(enlace).catch(() => undefined); }} />
        </>
      ) : (
        <>
          <TouchableOpacity
            onPress={() => setAcepto((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: acepto }}
            style={[styles.casilla, dir.contenedor]}
          >
            <Ionicons name={acepto ? 'checkbox' : 'square-outline'} size={22} color={acepto ? P.tinta : P.tintaDeshabilitada} />
            <Text style={[styles.texto, styles.flex, textoPortada(14, '500'), dir.texto]}>{t('weels.witeVerifyConsent', { proveedor: PROVEEDOR_DE_VERIFICACION })}</Text>
          </TouchableOpacity>
          <BotonPrincipal texto={t('weels.witeVerifyStart')} icono="perfilWee" onPress={empezar} deshabilitado={!acepto} ocupado={ocupado} />
        </>
      )}
      {aviso ? <Aviso texto={t(aviso)} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  tarjeta: { gap: SP.sm, padding: SP.md, borderRadius: 14, backgroundColor: P.modulo },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: SP.sm },
  titulo: { color: P.tinta, flex: 1 },
  texto: { color: P.tintaSecundaria },
  casilla: { flexDirection: 'row', alignItems: 'flex-start', gap: SP.sm, paddingVertical: SP.xs },
  flex: { flex: 1, minWidth: 0, color: P.tinta },
});

export default VerificarCaraBytePlus;
