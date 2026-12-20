port module Main exposing (Model, main)

import Browser
import Html exposing (Html, a, button, code, div, footer, h1, h2, header, input, label, nav, p, pre, section, span, text, textarea)
import Html.Attributes as A exposing (attribute, class, disabled, href, id)
import Html.Events exposing (onCheck, onClick, onInput)
import Json.Decode as Decode exposing (Decoder)
import Verifier exposing (Attempt(..), Draft(..), Event(..), Phase(..), Verdict(..))


port request : { id : Int, operation : String, text : String } -> Cmd msg


port response : (Decode.Value -> msg) -> Sub msg


port editorFocus : { action : String, offset : Int } -> Cmd msg


type alias Page =
    { lead : String
    , key : String
    , envelope : String
    , wireCopy : String
    , project : String
    , console : String
    , licenses : String
    , repo : String
    }


type Model
    = InvalidExample
    | PageReady Page Verifier.Model


main : Program Decode.Value Model Event
main =
    Browser.element
        { init = init
        , view = view
        , update = update
        , subscriptions = \_ -> response Incoming
        }


pageDecoder : Decoder Page
pageDecoder =
    Decode.map8 Page
        (Decode.field "lead" Decode.string)
        (Decode.field "key" Decode.string)
        (Decode.field "envelope" Decode.string)
        (Decode.field "wireCopy" Decode.string)
        (Decode.field "project" Decode.string)
        (Decode.field "console" Decode.string)
        (Decode.field "licenses" Decode.string)
        (Decode.field "repo" Decode.string)



-- @big_o {"function":"Main.init","id":"read_fixture","n":"fixture characters","work":"characters decoded","model":"O(n)"}


init : Decode.Value -> ( Model, Cmd Event )
init flags =
    case Decode.decodeValue (Decode.map2 Tuple.pair pageDecoder (Decode.field "message" Decode.string)) flags of
        Ok ( page, message ) ->
            case Decode.decodeString (Decode.field "sig" Decode.string) page.envelope of
                Ok signature ->
                    ( PageReady page (Verifier.initial message signature), Cmd.none )

                Err _ ->
                    ( InvalidExample, Cmd.none )

        Err _ ->
            ( InvalidExample, Cmd.none )



-- @big_o {"function":"Main.update","id":"demo_update","n":"draft and reply characters","work":"characters handled","model":"O(n)"}


update : Event -> Model -> ( Model, Cmd Event )
update event model =
    case model of
        InvalidExample ->
            ( model, Cmd.none )

        PageReady page current ->
            let
                ( next, attempt ) =
                    Verifier.step event current

                effect : Cmd Event
                effect =
                    case attempt of
                        None ->
                            Cmd.none

                        EncodeText serial body ->
                            request { id = serial, operation = "encode", text = body }

                        Check serial wire ->
                            request { id = serial, operation = "verify", text = wire }

                focus : Cmd Event
                focus =
                    case ( event, next.draft ) of
                        ( Preset, Message body ) ->
                            case String.indexes "\"2\"" body of
                                first :: _ ->
                                    editorFocus { action = "select", offset = first + 1 }

                                [] ->
                                    Cmd.none

                        ( Switch, _ ) ->
                            editorFocus { action = "switch", offset = 0 }

                        ( Reset, _ ) ->
                            editorFocus { action = "reset", offset = 0 }

                        _ ->
                            if current.phase == Loading && next.phase == Encoding then
                                editorFocus { action = "start", offset = 0 }

                            else
                                Cmd.none
            in
            ( PageReady page next, Cmd.batch [ effect, focus ] )



-- @big_o {"function":"Main.view","id":"render_document","n":"visible characters","work":"text rendered","model":"O(n)"}


view : Model -> Html Event
view model =
    case model of
        InvalidExample ->
            p [ attribute "role" "alert" ] [ text "Could not load the public example. Reload the page to try again." ]

        PageReady page current ->
            div [ id "app" ]
                [ header []
                    [ div [ class "brand" ] [ span [ class "icon", attribute "aria-hidden" "true" ] [], text "Sigil" ]
                    , nav []
                        [ a [ href "#wire" ] [ text "Envelope" ]
                        , a [ href "#cli" ] [ text "CLI" ]
                        , a [ href page.repo ] [ text "GitHub ↗" ]
                        ]
                    ]
                , Html.main_ []
                    [ h1 [] [ text "Change a byte. ", Html.em [] [ text "Check the seal." ] ]
                    , p [ class "lead" ] [ text page.lead ]
                    , div [ class "workspace" ]
                        [ editor current
                        , envelopeView page current
                        , reference page
                        ]
                    ]
                , footer []
                    [ span [] [ text "Sigil / Ed25519" ]
                    , a [ href "#demo" ] [ text "Back to the message ↑" ]
                    ]
                , Html.details []
                    [ Html.summary [] [ text "Runtime and licenses" ]
                    , p []
                        [ text "This page bundles Elm, the Zig verifier and "
                        , a [ href page.project ] [ text "printable-binary" ]
                        , text ". Save the HTML file to run it offline. No signing key is included."
                        ]
                    , pre [] [ text page.licenses ]
                    ]
                ]



-- @big_o {"function":"Main.editor","id":"render_editor","n":"draft characters","work":"text rendered","model":"O(n)"}


editor : Verifier.Model -> Html Event
editor model =
    let
        ( title, body, limit ) =
            case model.draft of
                Message draft ->
                    ( "Signed message", draft, 1024 )

                Envelope raw ->
                    ( "Envelope text", raw.text, 4096 )

        locked : Bool
        locked =
            model.phase == Loading || model.phase == Unavailable

        actions : List (Html Event)
        actions =
            [ button [ id "edit", disabled locked, onClick Preset ] [ text "Change 1 → 2" ]
            , button [ id "reset", disabled locked, onClick Reset ] [ text "Reset" ]
            ]
    in
    div [ class "work" ]
        [ section [ id "demo", attribute "aria-label" "Try verification" ]
            [ div [ class "editor" ]
                [ div [ class "row" ]
                    [ label [ class "tag", A.for "message" ] [ text title ]
                    , span [ id "count" ]
                        [ text
                            (if locked then
                                "Example"

                             else if model.size == 1 then
                                "1 byte"

                             else
                                String.fromInt model.size ++ " bytes"
                            )
                        ]
                    ]
                , textarea
                    [ id "message"
                    , A.rows 7
                    , A.maxlength limit
                    , A.value body
                    , disabled locked
                    , attribute "aria-describedby" "hint"
                    , attribute "spellcheck" "false"
                    , attribute "autocapitalize" "off"
                    , attribute "autocomplete" "off"
                    , onInput Type
                    ]
                    []
                , div [ class "actions" ] actions
                ]
            , result model
            ]
        , p [ id "hint", class "note" ]
            [ text
                (case model.draft of
                    Message _ ->
                        "Verify locally with WebAssembly. Use test data only. The public key stays fixed."

                    Envelope _ ->
                        "Only the public test key is available. Returning to the message discards envelope edits."
                )
            ]
        , case model.phase of
            Complete verdict ->
                let
                    ( status, payload ) =
                        case verdict of
                            Verified plaintext ->
                                ( "0", plaintext )

                            Rejected ->
                                ( "1", "" )

                            Malformed ->
                                ( "65", "" )
                in
                Html.details []
                    [ Html.summary [] [ text ("Current output · CLI exit " ++ status) ]
                    , pre [] [ code [ id "payload" ] [ text payload ] ]
                    ]

            _ ->
                text ""
        ]


result : Verifier.Model -> Html Event
result model =
    let
        ( state, title, explanation ) =
            case model.phase of
                Loading ->
                    ( "static", "Loading verifier", "Opening the local WebAssembly module." )

                Encoding ->
                    ( "pending", "Encoding", "Preparing the envelope." )

                Checking ->
                    ( "pending", "Checking", "Verifying the signature." )

                Failed ->
                    ( "error", "Could not verify", "The verifier returned an error. Reset to try the example again." )

                Unavailable ->
                    ( "static", "Static example", "Live verification is unavailable. Use the CLI example to check this document." )

                Complete Rejected ->
                    ( "invalid", "Signature rejected", "The signature does not match. Sigil returns no payload." )

                Complete Malformed ->
                    ( "malformed", "Invalid envelope", "Check the field order, encoding and signature format. Sigil cannot verify these bytes." )

                Complete (Verified _) ->
                    ( "valid"
                    , "Signature valid"
                    , if model.folded then
                        "Line breaks changed the envelope. The signed bytes still match."

                      else
                        "The message matches the signature under the public test key."
                    )
    in
    div [ id "result", attribute "data-state" state ]
        [ div [ id "seal", attribute "aria-hidden" "true" ] []
        , div [ attribute "role" "status", attribute "aria-atomic" "true" ]
            [ Html.node "output" [ id "status", A.for "message fold" ] [ text title ]
            , p [ id "explanation" ] [ text explanation ]
            ]
        ]



-- @big_o {"function":"Main.envelopeView","id":"render_wire","n":"wire characters","work":"text rendered","model":"O(n)"}


envelopeView : Page -> Verifier.Model -> Html Event
envelopeView page model =
    let
        locked : Bool
        locked =
            model.phase == Loading || model.phase == Unavailable

        toggle : String
        toggle =
            case model.draft of
                Message _ ->
                    "Edit envelope"

                Envelope _ ->
                    "Back to message"
    in
    section [ id "wire" ]
        [ div [ class "row" ]
            [ h2 [] [ text "Inside the envelope" ]
            , label [ class "toggle" ]
                [ input [ A.type_ "checkbox", id "fold", disabled locked, A.checked model.folded, onCheck Fold ] []
                , text "Fold lines like email"
                ]
            ]
        , p [] [ a [ href page.project ] [ text "Printable-binary" ], text page.wireCopy ]
        , pre []
            [ code [ id "envelope" ]
                [ text
                    (if locked then
                        page.envelope

                     else
                        model.wire
                    )
                ]
            ]
        , button [ id "switch", disabled locked, onClick Switch ] [ text toggle ]
        , Html.details []
            [ Html.summary [] [ text "Public verification key" ]
            , pre [] [ code [ id "key" ] [ text page.key ] ]
            , p [] [ text "The message editor reuses the original signature. Edit the envelope to try other line breaks or malformed input." ]
            ]
        ]



-- @big_o {"function":"Main.reference","id":"render_cli","n":"output characters","work":"text rendered","model":"O(n)"}


reference : Page -> Html Event
reference page =
    section [ id "cli" ]
        [ h2 [] [ text "Verify from the command line" ]
        , p []
            [ text "Save the original envelope as "
            , code [] [ text "license.sigil" ]
            , text " and its key as "
            , code [] [ text "demo.pub" ]
            , text ". The CLI prints the verified message to stdout and the status to stderr."
            ]
        , pre [] [ code [] [ text page.console ] ]
        , p []
            [ a [ href (page.repo ++ "#build-and-use") ] [ text "Build Sigil" ]
            , text " · "
            , a [ href (page.repo ++ "/blob/yolo/docs/DESIGN.md") ] [ text "Read the format specification" ]
            ]
        ]
