/*
 * LÍMITE DE ERROR DEL GRABADOR CON AVATAR. Si algo del avatar en vivo falla al pintar (módulo nativo, avatar mal
 * preparado, un dato inesperado), se cae SOLO el grabador: sale un aviso en su lugar y, si la pantalla lo ofrece, la
 * cámara normal. La app entera sigue viva (antes, cualquier fallo aquí subía hasta el ErrorBoundary de App.tsx).
 */
import React from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { useIdioma } from '../../contexts/IdiomaContext';
import { PRUEBA_AVATAR } from '../../constants/pruebaAvatar';
import { estilosGrabadorConAvatar as s } from './GrabadorConAvatar.estilos';

interface Props {
  children: React.ReactNode;
  visible: boolean;
  onCerrar: () => void;
  onCamaraNormal?: () => void;
}

interface Textos {
  aviso: string;
  camaraNormal: string;
  cerrar: string;
}

class Limite extends React.Component<Props & { textos: Textos }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.warn('avatar-en-vivo: el grabador falló y se aísla', error);
  }

  componentDidUpdate(prev: Props & { textos: Textos }) {
    // Al volver a abrir el grabador se reintenta desde cero.
    if (!prev.visible && this.props.visible && this.state.error) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!this.props.visible) return null;
    const { textos, onCerrar, onCamaraNormal } = this.props;
    return (
      <Modal visible animationType="fade" onRequestClose={onCerrar}>
        <View style={s.permiso}>
          <Text style={s.permisoTexto}>{textos.aviso}</Text>
          {PRUEBA_AVATAR ? <Text style={s.permisoTexto} selectable>{String(error)}</Text> : null}
          {onCamaraNormal ? (
            <TouchableOpacity style={s.permisoBoton} onPress={onCamaraNormal} accessibilityRole="button">
              <Text style={s.permisoBotonTexto}>{textos.camaraNormal}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={s.permisoBoton} onPress={onCerrar} accessibilityRole="button">
            <Text style={s.permisoBotonTexto}>{textos.cerrar}</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }
}

const LimiteDelGrabador: React.FC<Props> = (props) => {
  const { t } = useIdioma();
  return (
    <Limite
      {...props}
      textos={{ aviso: t('avatarLive.errGeneric'), camaraNormal: t('avatarLive.normalCamera'), cerrar: t('avatarLive.close') }}
    />
  );
};

export default LimiteDelGrabador;
