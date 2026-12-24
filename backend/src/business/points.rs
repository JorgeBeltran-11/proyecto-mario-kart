//! Sistema de puntos estilo Fórmula 1.
//!
//! Vive en negocio porque es una regla del juego: si mañana se otorga un punto
//! extra por vuelta rápida, se cambia aquí y ni el SQL ni el JSON se enteran.
//! No se calcula en SQL para poder probarlo sin base de datos.

/// Puntos para las posiciones 1..=10. De la 11 en adelante: 0.
pub const F1_POINTS: [u32; 10] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/// `position` empieza en 1.
pub fn points_for_position(position: u32) -> u32 {
    if position == 0 {
        return 0;
    }
    F1_POINTS
        .get((position - 1) as usize)
        .copied()
        .unwrap_or(0)
}
