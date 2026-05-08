import 'package:hive/hive.dart';

// typeId 0 — reserved for UploadJobEntry. Do not reuse.
class UploadJobEntry extends HiveObject {
  String  id;
  String  filePath;
  String  mimeType;
  String? caption;
  String? postType;
  String  status;       // pending | uploading | done | failed
  int     retryCount;
  String? uploadId;     // from /api/uploads/init
  String? assetId;      // from /api/uploads/complete
  String? errorMessage;
  int     createdAt;    // epoch ms

  UploadJobEntry({
    required this.id,
    required this.filePath,
    required this.mimeType,
    this.caption,
    this.postType,
    this.status      = 'pending',
    this.retryCount  = 0,
    this.uploadId,
    this.assetId,
    this.errorMessage,
    required this.createdAt,
  });
}

class UploadJobEntryAdapter extends TypeAdapter<UploadJobEntry> {
  @override
  final int typeId = 0;

  @override
  UploadJobEntry read(BinaryReader reader) {
    return UploadJobEntry(
      id:           reader.readString(),
      filePath:     reader.readString(),
      mimeType:     reader.readString(),
      caption:      reader.read() as String?,
      postType:     reader.read() as String?,
      status:       reader.readString(),
      retryCount:   reader.readInt(),
      uploadId:     reader.read() as String?,
      assetId:      reader.read() as String?,
      errorMessage: reader.read() as String?,
      createdAt:    reader.readInt(),
    );
  }

  @override
  void write(BinaryWriter writer, UploadJobEntry obj) {
    writer.writeString(obj.id);
    writer.writeString(obj.filePath);
    writer.writeString(obj.mimeType);
    writer.write(obj.caption);
    writer.write(obj.postType);
    writer.writeString(obj.status);
    writer.writeInt(obj.retryCount);
    writer.write(obj.uploadId);
    writer.write(obj.assetId);
    writer.write(obj.errorMessage);
    writer.writeInt(obj.createdAt);
  }
}
