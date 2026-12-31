class ErrorCode {
  static const authError = 'auth_error';
  static const networkError = 'network_error';
  static const notFound = 'not_found';
  static const conflict = 'conflict';

  String? code;
  String? message;
  Map<String, dynamic>? extraData;

  ErrorCode.fromString({this.code, this.message, this.extraData});

  @override
  String toString() {
    if (message != null) return message!;
    return 'Unknown error';
  }

  String toLocalString() {
    if (message != null) return message!;
    return 'Unknown error';
  }
}
