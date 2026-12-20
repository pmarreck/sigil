module Verifier exposing (Attempt(..), Draft(..), Event(..), Model, Phase(..), Verdict(..), initial, step, wrap)

import Json.Decode as Decode exposing (Decoder)
import Json.Encode as Encode


type Draft
    = Message String
    | Envelope { message : String, text : String }


type Phase
    = Loading
    | Encoding
    | Checking
    | Complete Verdict
    | Failed
    | Unavailable


type Verdict
    = Verified String
    | Rejected
    | Malformed


type alias Model =
    { original : String
    , signature : String
    , draft : Draft
    , folded : Bool
    , wire : String
    , size : Int
    , serial : Int
    , phase : Phase
    }


type Event
    = Type String
    | Fold Bool
    | Switch
    | Preset
    | Reset
    | Incoming Decode.Value


type Attempt
    = None
    | EncodeText Int String
    | Check Int String


initial : String -> String -> Model
initial original signature =
    { original = original, signature = signature, draft = Message original, folded = False, wire = "", size = 0, serial = 0, phase = Loading }



-- @big_o {"function":"Verifier.wrap","id":"email","n":"code points","work":"characters visited","model":"O(n)"}


wrap : String -> String
wrap input =
    let
        chunks : List Char -> List String -> List String
        chunks remaining acc =
            case remaining of
                [] ->
                    List.reverse acc

                _ ->
                    chunks (List.drop 32 remaining) (String.fromList (List.take 32 remaining) :: acc)
    in
    String.join "\u{000D}\n" (chunks (String.toList input) [])



-- @big_o {"function":"Verifier.check","id":"check_wire","n":"wire characters","work":"characters folded","model":"O(n)"}


check : String -> Model -> ( Model, Attempt )
check input model =
    let
        wire : String
        wire =
            if model.folded then
                wrap input

            else
                input
    in
    ( { model | phase = Checking, wire = wire }, Check model.serial wire )



-- @big_o {"function":"Verifier.begin","id":"begin_edit","n":"draft characters","work":"characters folded","model":"O(n)"}


begin : Draft -> Model -> ( Model, Attempt )
begin draft model =
    let
        next : Model
        next =
            { model | draft = draft, serial = model.serial + 1, wire = "", size = 0 }
    in
    case draft of
        Message body ->
            ( { next | phase = Encoding }, EncodeText next.serial body )

        Envelope raw ->
            check raw.text next



-- @big_o {"function":"Verifier.step","id":"transition","n":"event and draft characters","work":"characters processed","model":"O(n)"}


step : Event -> Model -> ( Model, Attempt )
step event model =
    case event of
        Incoming value ->
            case Decode.decodeValue (replyDecoder model) value of
                Ok result ->
                    result

                Err _ ->
                    ( { model | phase = Failed }, None )

        Type body ->
            case model.draft of
                Message _ ->
                    begin (Message body) model

                Envelope raw ->
                    begin (Envelope { raw | text = body }) model

        Switch ->
            case model.draft of
                Message body ->
                    begin (Envelope { message = body, text = model.wire }) { model | folded = False }

                Envelope raw ->
                    begin (Message raw.message) { model | folded = False }

        Fold enabled ->
            begin model.draft { model | folded = enabled }

        Preset ->
            begin (Message (String.replace "max_major = \"1\"" "max_major = \"2\"" model.original)) model

        Reset ->
            begin (Message model.original) { model | folded = False }



-- @big_o {"function":"Verifier.replyDecoder","id":"decode_reply","n":"port text characters","work":"characters decoded and encoded","model":"O(n)"}


replyDecoder : Model -> Decoder ( Model, Attempt )
replyDecoder model =
    Decode.field "kind" Decode.string
        |> Decode.andThen
            (\kind ->
                case ( model.phase, kind ) of
                    ( Loading, "ready" ) ->
                        Decode.succeed (begin model.draft model)

                    ( Loading, "unavailable" ) ->
                        Decode.succeed ( { model | phase = Unavailable }, None )

                    _ ->
                        Decode.field "id" Decode.int
                            |> Decode.andThen
                                (\serial ->
                                    if serial /= model.serial then
                                        Decode.succeed ( model, None )

                                    else
                                        currentReply model kind
                                )
            )



-- @big_o {"function":"Verifier.currentReply","id":"apply_reply","n":"payload characters","work":"characters serialized","model":"O(n)"}


currentReply : Model -> String -> Decoder ( Model, Attempt )
currentReply model kind =
    let
        finish : Verdict -> Int -> ( Model, Attempt )
        finish verdict bytes =
            case model.draft of
                Message _ ->
                    ( { model | phase = Complete verdict }, None )

                Envelope _ ->
                    ( { model | phase = Complete verdict, size = bytes }, None )
    in
    case ( model.phase, kind ) of
        ( Encoding, "encoded" ) ->
            Decode.map2
                (\data bytes ->
                    check
                        (Encode.encode 0
                            (Encode.object
                                [ ( "data", Encode.string data )
                                , ( "sigtype", Encode.string "Ed25519" )
                                , ( "sig", Encode.string model.signature )
                                ]
                            )
                        )
                        { model | size = bytes }
                )
                (Decode.field "data" Decode.string)
                byteCount

        ( Checking, "verified" ) ->
            Decode.map2 (\payload bytes -> finish (Verified payload) bytes)
                (Decode.field "payload" Decode.string)
                byteCount

        ( Checking, "rejected" ) ->
            Decode.map (finish Rejected) byteCount

        ( Checking, "malformed" ) ->
            Decode.map (finish Malformed) byteCount

        _ ->
            Decode.fail "Unexpected verifier response"


byteCount : Decoder Int
byteCount =
    Decode.field "bytes" Decode.int
        |> Decode.andThen
            (\bytes ->
                if bytes >= 0 && bytes <= 16384 then
                    Decode.succeed bytes

                else
                    Decode.fail "Invalid byte count"
            )
