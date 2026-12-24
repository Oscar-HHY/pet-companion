#import <React/RCTBridgeModule.h>
                                                                                                                                          
@interface RCT_EXTERN_MODULE(CompanionActivityModule, NSObject)
                                                                                                                                          
RCT_EXTERN_METHOD(patCounts:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(
  startActivity:(NSString *)payloadJson
  resolve:(RCTPromiseResolveBlock)resolve
  reject:(RCTPromiseRejectBlock)reject
)
                                                          
RCT_EXTERN_METHOD(
  syncPet:(NSString *)payloadJson
  resolve:(RCTPromiseResolveBlock)resolve
  reject:(RCTPromiseRejectBlock)reject
)
RCT_EXTERN_METHOD(
  clearPet:(RCTPromiseResolveBlock)resolve
  reject:(RCTPromiseRejectBlock)reject
)
 
RCT_EXTERN_METHOD(
  stopActivity:(RCTPromiseResolveBlock)resolve
  reject:(RCTPromiseRejectBlock)reject
)
                                                                                                                                          
RCT_EXTERN_METHOD(captureView:(NSString *)testID resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(sheetReference:(NSString *)uri pose:(NSString *)pose resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(checkSheet:(NSString *)uri pose:(NSString *)pose resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
@end
