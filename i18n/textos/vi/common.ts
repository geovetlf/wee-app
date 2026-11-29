/*
 * VIETNAMITA — Lo que se repite por toda la app: botones, estados y errores comunes.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 */
export const common: typeof import('../es/common').common = {
  cancel: 'Hủy',
  save: 'Lưu',
  delete: 'Xóa',
  close: 'Đóng',
  back: 'Quay lại',
  next: 'Tiếp',
  done: 'Xong',
  accept: 'Đồng ý',
  send: 'Gửi',
  share: 'Chia sẻ',
  retry: 'Thử lại',
  mediaUnavailable: 'Tệp này không khả dụng',
  loading: 'Đang tải…',
  error: 'Lỗi',
  somethingWentWrong: 'Đã xảy ra lỗi',
  noResults: 'Không có kết quả',
  notAvailable: 'Không khả dụng',
  comingSoon: 'Sắp ra mắt',
  new: 'Mới',
  seeAll: 'Xem tất cả →',
  guest: 'Khách',
  anonymousUser: 'Người dùng ẩn danh',
  user: 'Người dùng',
  yes: 'Có',
  no: 'Không',
  loadMore: 'Tải thêm bài viết',
  postsCount_one: '{{cantidad}} bài viết',
  postsCount_other: '{{cantidad}} bài viết',
  someone: 'Ai đó',
  labelValue: '{{etiqueta}}: {{valor}}',
};
